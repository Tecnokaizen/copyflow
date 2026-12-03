-- consolidate-tenant-entitlements · migración A1 (aditiva, sin cambio de comportamiento)
-- BIL-13: lectura única de derechos efectivos.
--
-- resolve_tenant_entitlements_v1(p_tenant_id) devuelve en un JSON:
--   access   'normal' | 'inactive' (tenants.active). grace/restricted los
--            aportará add-subscription-dunning-and-recovery.
--   plan     código y estado de la suscripción que usa el plan (la misma fila
--            que tenant_has_feature: active/trialing más reciente, sin filtrar
--            livemode) o null.
--   features cada código de public.features → {enabled, source}, con source
--            override | plan | held | none. Mismas reglas que
--            tenant_has_feature (20261028090000): override primero, plan con
--            active/trialing, una función retenida apaga el derecho de plan.
--   storage  resolve_tenant_storage_capacity_v1 tal cual (incluye ofertas y la
--            capacidad vigente de SUR4).
--   structural los códigos core_* (BIL-21): derechos estructurales, sin límite.
--
-- Regla de equivalencia: para cada tenant y función, enabled es exactamente lo
-- que devuelve tenant_has_feature, y storage lo que devuelve
-- resolve_tenant_storage_capacity_v1 (phase78). No cambia ningún derecho.
-- Rollback: supabase/rollbacks/20261204110000_tenant_entitlements_read_v1.sql.
-- Aplicar en Production exige autorización independiente.

create or replace function public.resolve_tenant_entitlements_v1(p_tenant_id uuid)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path to ''
  as $function$
declare
  v_role text := coalesce(auth.role(), '');
  v_active boolean;
  v_sub record;
  v_features jsonb;
begin
  -- Mismo control de acceso que tenant_has_feature: authenticated solo con
  -- membresía activa; service_role y sesiones directas de plataforma, sí.
  if v_role = 'service_role'
     or (v_role = '' and session_user in ('postgres', 'supabase_admin'))
  then
    null;
  elsif v_role = 'authenticated'
     and exists (
       select 1
       from public.memberships m
       where m.tenant_id = p_tenant_id
         and m.user_id = auth.uid()
         and m.active is true
     )
  then
    null;
  else
    return null;
  end if;

  select t.active into v_active from public.tenants t where t.id = p_tenant_id;
  if not found then
    return null;
  end if;

  -- Fila de plan: la misma que el respaldo de tenant_has_feature.
  select s.id, s.status, p.code
  into v_sub
  from public.subscriptions s
  join public.plans p on p.id = s.plan_id
  where s.tenant_id = p_tenant_id
    and s.status in ('active', 'trialing')
  order by s.created_at desc
  limit 1;

  select coalesce(
    pg_catalog.jsonb_object_agg(f.code, pg_catalog.jsonb_build_object(
      'enabled', case
        when o.feature_id is not null then coalesce(o.enabled, false)
        when coalesce(pf.enabled, false) and r.state = 'held' then false
        else coalesce(pf.enabled, false)
      end,
      'source', case
        when o.feature_id is not null then 'override'
        when coalesce(pf.enabled, false) and r.state = 'held' then 'held'
        when coalesce(pf.enabled, false) then 'plan'
        else 'none'
      end
    ) order by f.code),
    '{}'::jsonb
  )
  into v_features
  from public.features f
  left join public.tenant_feature_overrides o
    on o.tenant_id = p_tenant_id and o.feature_id = f.id
  left join public.subscriptions s
    on s.id = v_sub.id
  left join public.plan_features pf
    on pf.plan_id = s.plan_id and pf.feature_id = f.id
  left join billing_private.feature_rollouts r
    on r.feature_id = f.id;

  return pg_catalog.jsonb_build_object(
    'tenant_id', p_tenant_id,
    'access', case when v_active is true then 'normal' else 'inactive' end,
    'plan', case when v_sub.id is null then null else pg_catalog.jsonb_build_object(
      'code', v_sub.code, 'subscription_id', v_sub.id, 'status', v_sub.status
    ) end,
    'features', v_features,
    'storage', public.resolve_tenant_storage_capacity_v1(p_tenant_id),
    'structural', pg_catalog.jsonb_build_array('core_clients', 'core_orders', 'core_team')
  );
end;
$function$;

comment on function public.resolve_tenant_entitlements_v1(uuid) is
  'BIL-13: derechos efectivos de un tenant en una lectura (acceso, plan, funciones con su fuente, almacenamiento y derechos estructurales). Equivalente a tenant_has_feature y resolve_tenant_storage_capacity_v1. NULL sin membresía activa.';

revoke all on function public.resolve_tenant_entitlements_v1(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.resolve_tenant_entitlements_v1(uuid)
  to authenticated, service_role;
