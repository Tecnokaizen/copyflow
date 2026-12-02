-- Rollback de 20261203110000_order_unarchive_balance_guard_v1.sql.
-- Elimina los objetos nuevos y restaura archive_order(uuid, uuid) a su cuerpo de 20261022120000.
-- OJO: restaurarla reabre la vía que archiva con saldo pendiente sin aviso.
-- Los pedidos desarchivados mientras tanto simplemente siguen siendo editables y sus
-- filas `order.unarchived` del activity_log se conservan (histórico, no se borra).
\set ON_ERROR_STOP on

drop trigger if exists trg_orders_activity_log_unarchived on public.orders;
drop function if exists public.tg_activity_log_order_unarchived();
drop function if exists public.archive_order_v2(uuid, uuid, boolean);
drop function if exists public.unarchive_order_v1(uuid, uuid);

-- Restaura archive_order (cuerpo literal de 20261022120000_order_direct_write_guard_v1.sql).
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
