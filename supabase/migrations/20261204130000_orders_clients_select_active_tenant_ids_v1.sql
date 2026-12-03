-- SCY-10 · Lectura de orders y clients por pertenencia evaluada una vez por sentencia.
-- Change: add-rls-active-tenants-initplan (M-C; autorización expresa de Ruben, SDD-045).
--
-- Problema: orders_select_member y clients_select_member usan
-- is_tenant_member(tenant_id), SECURITY DEFINER evaluada una vez por fila
-- inspeccionada; cualquier lectura con filtro de texto cuesta tiempo lineal en
-- las filas del tenant, no en las devueltas.
--
-- Solución: active_tenant_ids() devuelve una sola vez los tenants activos con
-- membresía activa del usuario actual (mismas condiciones que
-- is_active_tenant_member), y las dos políticas SELECT la evalúan como InitPlan:
--   tenant_id = any (((select public.active_tenant_ids()))::uuid[])
-- El select escalar intermedio es lo que fuerza la evaluación única; sin él la
-- función volvería a evaluarse por fila.
--
-- Alcance: SOLO las dos políticas SELECT. Las políticas de INSERT y UPDATE, las
-- RPC y is_tenant_member / is_active_tenant_member no cambian.
-- Se usa ALTER POLICY (atómico: la tabla nunca queda sin política) y se
-- comprueba antes que las políticas existen con la definición esperada.
-- Rollback: supabase/rollbacks/20261204130000_orders_clients_select_active_tenant_ids_v1.sql

begin;

set local lock_timeout = '5s';

-- Precondición: las dos políticas existen, son permisivas, de SELECT, para
-- authenticated y su condición es exactamente is_tenant_member(tenant_id).
do $$
declare
  v_table text;
  v_policy text;
  v_qual text;
begin
  foreach v_table in array array['orders', 'clients'] loop
    select p.qual, p.policyname
      into v_qual, v_policy
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = v_table
      and p.policyname = v_table || '_select_member'
      and p.cmd = 'SELECT'
      and p.permissive = 'PERMISSIVE'
      and p.roles = '{authenticated}';
    if v_policy is null then
      raise exception 'SCY-10 precondition: policy %_select_member (SELECT, PERMISSIVE, authenticated) not found on public.%', v_table, v_table;
    end if;
    if replace(v_qual, 'public.', '') <> '(is_tenant_member(tenant_id))' and replace(v_qual, 'public.', '') <> 'is_tenant_member(tenant_id)' then
      raise exception 'SCY-10 precondition: unexpected definition of %_select_member: %', v_table, v_qual;
    end if;
  end loop;
end
$$;

create or replace function public.active_tenant_ids()
  returns uuid[]
  language sql
  stable
  security definer
  set search_path to ''
as $function$
  select coalesce(array_agg(m.tenant_id), '{}'::uuid[])
  from public.memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = auth.uid()
    and m.active = true
    and t.active = true;
$function$;

revoke all on function public.active_tenant_ids() from public;
revoke all on function public.active_tenant_ids() from anon;
grant execute on function public.active_tenant_ids() to authenticated, postgres, service_role;

alter policy orders_select_member on public.orders
  using (tenant_id = any (((select public.active_tenant_ids()))::uuid[]));

alter policy clients_select_member on public.clients
  using (tenant_id = any (((select public.active_tenant_ids()))::uuid[]));

commit;
