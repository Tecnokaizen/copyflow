-- ORD-03 / ORD-07 · Desarchivado controlado y aviso de saldo al archivar.
-- Change: add-order-unarchive-and-balance-guard. Migración A (aditiva, expand/contract):
-- funciones y un trigger nuevos, y `archive_order(uuid, uuid)` pasa a fallar cerrada ante
-- saldo pendiente (misma firma, mismos permisos) para que la guarda no se pueda eludir con
-- la RPC antigua. Su retirada es una migración posterior a la ventana de compatibilidad.
--
-- 1. unarchive_order_v1: solo owner/admin; bloquea la fila; usa los marcadores
--    app.order_lifecycle y app.order_write como archive_order; escribe solo
--    archived_at (a NULL) y updated_at. Referencia, estado, cobros, justificantes y
--    actividad previa no se tocan. Repetirlo es un replay.
-- 2. archive_order_v2: igual que archive_order más `p_confirm_pending_balance`. Con
--    saldo pendiente y sin confirmar no escribe y devuelve `pending_balance` con
--    total, cobrado y pendiente. Un pedido ya archivado sigue siendo replay antes de
--    mirar el saldo. Un total sin definir no tiene saldo calculable: no avisa.
-- 3. tg_activity_log_order_unarchived: registra `order.unarchived` en la transición
--    inversa de la que audita tg_activity_log_order_archived.

CREATE OR REPLACE FUNCTION public.unarchive_order_v1 (
  p_order_id  uuid,
  p_tenant_id uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not authenticated'
      USING ERRCODE = '28000';
  END IF;

  IF p_order_id IS NULL OR p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'p_order_id and p_tenant_id are required'
      USING ERRCODE = '22023';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']::text[]
  ) THEN
    RAISE EXCEPTION 'tenant access denied'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order not found'
      USING ERRCODE = 'P0002';
  END IF;

  -- Idempotent: not archived → return current row, no write.
  IF v_order.archived_at IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'order', pg_catalog.jsonb_build_object(
        'id', v_order.id,
        'reference', v_order.reference,
        'status_id', v_order.status_id,
        'archived_at', NULL
      ),
      'replay', true
    );
  END IF;

  PERFORM pg_catalog.set_config('app.order_lifecycle', 'validated', true);

  PERFORM pg_catalog.set_config('app.order_write', 'validated', true);
  UPDATE public.orders
  SET
    archived_at = NULL,
    updated_at = v_now
  WHERE id = v_order.id
    AND tenant_id = p_tenant_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'could not unarchive order'
      USING ERRCODE = 'P0001';
  END IF;

  -- Clear the marker only after the FOUND check: PERFORM overwrites FOUND.
  PERFORM pg_catalog.set_config('app.order_write', '', true);

  RETURN pg_catalog.jsonb_build_object(
    'order', pg_catalog.jsonb_build_object(
      'id', v_updated.id,
      'reference', v_updated.reference,
      'status_id', v_updated.status_id,
      'archived_at', NULL
    ),
    'replay', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.unarchive_order_v1(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unarchive_order_v1(uuid, uuid) TO authenticated, postgres;

CREATE OR REPLACE FUNCTION public.archive_order_v2 (
  p_order_id                uuid,
  p_tenant_id               uuid,
  p_confirm_pending_balance boolean DEFAULT false
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_order public.orders%rowtype;
  v_status public.order_statuses%rowtype;
  v_updated public.orders%rowtype;
  v_collected numeric(20,2);
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not authenticated'
      USING ERRCODE = '28000';
  END IF;

  IF p_order_id IS NULL OR p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'p_order_id and p_tenant_id are required'
      USING ERRCODE = '22023';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'manager', 'staff']::text[]
  ) THEN
    RAISE EXCEPTION 'tenant access denied'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_status
  FROM public.order_statuses
  WHERE id = v_order.status_id
    AND tenant_id = p_tenant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid order status'
      USING ERRCODE = '22023';
  END IF;

  -- Idempotent: already archived → return current row, no write, no balance check.
  IF v_order.archived_at IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'order', pg_catalog.jsonb_build_object(
        'id', v_order.id,
        'reference', v_order.reference,
        'status_id', v_order.status_id,
        'archived_at', v_order.archived_at
      ),
      'replay', true
    );
  END IF;

  IF v_status.is_closed IS NOT TRUE AND v_status.is_cancelled IS NOT TRUE THEN
    RAISE EXCEPTION 'order is not terminal'
      USING ERRCODE = '42501';
  END IF;

  -- Outstanding balance: total minus non-voided payments. An undefined total has none.
  IF v_order.total_amount IS NOT NULL AND NOT COALESCE(p_confirm_pending_balance, false) THEN
    SELECT COALESCE(pg_catalog.sum(p.amount), 0)::numeric(20,2)
    INTO v_collected
    FROM public.order_payments p
    WHERE p.order_id = v_order.id
      AND p.tenant_id = p_tenant_id
      AND p.voided_at IS NULL;

    IF v_order.total_amount > v_collected THEN
      RETURN pg_catalog.jsonb_build_object(
        'pending_balance', pg_catalog.jsonb_build_object(
          'total', v_order.total_amount,
          'collected', v_collected,
          'pending', v_order.total_amount - v_collected
        ),
        'replay', false
      );
    END IF;
  END IF;

  PERFORM pg_catalog.set_config('app.order_lifecycle', 'validated', true);

  PERFORM pg_catalog.set_config('app.order_write', 'validated', true);
  UPDATE public.orders
  SET
    archived_at = v_now,
    updated_at = v_now
  WHERE id = v_order.id
    AND tenant_id = p_tenant_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'could not archive order'
      USING ERRCODE = 'P0001';
  END IF;

  -- Clear the marker only after the FOUND check: PERFORM overwrites FOUND.
  PERFORM pg_catalog.set_config('app.order_write', '', true);

  RETURN pg_catalog.jsonb_build_object(
    'order', pg_catalog.jsonb_build_object(
      'id', v_updated.id,
      'reference', v_updated.reference,
      'status_id', v_updated.status_id,
      'archived_at', v_updated.archived_at
    ),
    'replay', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.archive_order_v2(uuid, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_order_v2(uuid, uuid, boolean) TO authenticated, postgres;

CREATE OR REPLACE FUNCTION public.tg_activity_log_order_unarchived()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF OLD.archived_at IS NULL OR NEW.archived_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'tenant_id cannot change with unarchive'
      USING ERRCODE = '42501';
  END IF;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated'
      USING ERRCODE = '28000';
  END IF;

  IF NOT public.is_tenant_member(NEW.tenant_id) THEN
    RAISE EXCEPTION 'tenant access denied'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.activity_log (
    tenant_id,
    user_id,
    team_member_id,
    action,
    entity_type,
    entity_id,
    previous_values,
    new_values,
    metadata
  ) VALUES (
    NEW.tenant_id,
    v_actor,
    NULL,
    'order.unarchived',
    'order',
    NEW.id,
    pg_catalog.jsonb_build_object(
      'archived_at', OLD.archived_at
    ),
    pg_catalog.jsonb_build_object(
      'archived_at', NEW.archived_at
    ),
    pg_catalog.jsonb_build_object(
      'reference', NEW.reference,
      'status_id', NEW.status_id
    )
  );

  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.tg_activity_log_order_unarchived() IS
  'DEFINER acotado: INSERT activity_log order.unarchived when archived_at goes from set to null.';

DROP TRIGGER IF EXISTS trg_orders_activity_log_unarchived ON public.orders;
CREATE TRIGGER trg_orders_activity_log_unarchived
  AFTER UPDATE OF archived_at ON public.orders
  FOR EACH ROW
  WHEN (OLD.archived_at IS DISTINCT FROM NEW.archived_at)
  EXECUTE FUNCTION public.tg_activity_log_order_unarchived();

REVOKE ALL ON FUNCTION public.tg_activity_log_order_unarchived() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tg_activity_log_order_unarchived() TO postgres;

-- 4. archive_order(uuid, uuid) antigua: misma firma y permisos, con la guarda de saldo. No
--    puede recibir confirmación, así que con saldo pendiente lanza P0001 y no escribe; la
--    aplicación desplegada recibe un error genérico en vez de archivar sin aviso. Sin
--    saldo (o con total sin definir) se comporta exactamente como antes.
CREATE OR REPLACE FUNCTION public.archive_order (
  p_order_id  uuid,
  p_tenant_id uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_order public.orders%rowtype;
  v_status public.order_statuses%rowtype;
  v_updated public.orders%rowtype;
  v_collected numeric(20,2);
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not authenticated'
      USING ERRCODE = '28000';
  END IF;

  IF p_order_id IS NULL OR p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'p_order_id and p_tenant_id are required'
      USING ERRCODE = '22023';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'manager', 'staff']::text[]
  ) THEN
    RAISE EXCEPTION 'tenant access denied'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_status
  FROM public.order_statuses
  WHERE id = v_order.status_id
    AND tenant_id = p_tenant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid order status'
      USING ERRCODE = '22023';
  END IF;

  -- Idempotent: already archived → return current row, no write.
  IF v_order.archived_at IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'order', pg_catalog.jsonb_build_object(
        'id', v_order.id,
        'reference', v_order.reference,
        'status_id', v_order.status_id,
        'archived_at', v_order.archived_at
      ),
      'replay', true
    );
  END IF;

  IF v_status.is_closed IS NOT TRUE AND v_status.is_cancelled IS NOT TRUE THEN
    RAISE EXCEPTION 'order is not terminal'
      USING ERRCODE = '42501';
  END IF;

  -- Balance guard (ORD-03). This signature has no way to confirm, so it fails closed:
  -- an order with an outstanding balance can only be archived through archive_order_v2
  -- with an explicit confirmation. An undefined total has no balance.
  IF v_order.total_amount IS NOT NULL THEN
    SELECT COALESCE(pg_catalog.sum(p.amount), 0)::numeric(20,2)
    INTO v_collected
    FROM public.order_payments p
    WHERE p.order_id = v_order.id
      AND p.tenant_id = p_tenant_id
      AND p.voided_at IS NULL;

    IF v_order.total_amount > v_collected THEN
      RAISE EXCEPTION 'order has an outstanding balance; archive it with archive_order_v2 and an explicit confirmation'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  PERFORM pg_catalog.set_config('app.order_lifecycle', 'validated', true);

  PERFORM pg_catalog.set_config('app.order_write', 'validated', true);
  UPDATE public.orders
  SET
    archived_at = v_now,
    updated_at = v_now
  WHERE id = v_order.id
    AND tenant_id = p_tenant_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'could not archive order'
      USING ERRCODE = 'P0001';
  END IF;

  -- Clear the marker only after the FOUND check: PERFORM overwrites FOUND.
  PERFORM pg_catalog.set_config('app.order_write', '', true);

  RETURN pg_catalog.jsonb_build_object(
    'order', pg_catalog.jsonb_build_object(
      'id', v_updated.id,
      'reference', v_updated.reference,
      'status_id', v_updated.status_id,
      'archived_at', v_updated.archived_at
    ),
    'replay', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.archive_order(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_order(uuid, uuid) TO authenticated, postgres;
