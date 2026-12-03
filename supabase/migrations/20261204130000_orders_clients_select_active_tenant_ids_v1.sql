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
--
-- Garantías (SDD-046):
--  * Se usa ALTER POLICY (atómico: la tabla nunca queda sin política).
--  * Las precondiciones son seguras frente a NULL y abortan, sin dejar ningún
--    cambio, si falta una política, si su definición difiere de la esperada
--    (USING nulo incluido) o si active_tenant_ids ya existe en public.
--  * La función se crea con CREATE FUNCTION (nunca OR REPLACE): una función
--    preexistente con ese nombre no se sobrescribe, aborta la migración.
--  * Las poscondiciones comprueban propietario, SECURITY DEFINER, STABLE,
--    search_path y las ACL efectivas antes del commit.
-- Rollback: supabase/rollbacks/20261204130000_orders_clients_select_active_tenant_ids_v1.sql

begin;

set local lock_timeout = '5s';

-- Precondiciones. Ninguna comparación puede evaluarse a NULL: cada condición se
-- formula con IS DISTINCT FROM / COALESCE y la ausencia de política es un error
-- explícito, no un resultado vacío.
do $$
declare
  v_table text;
  v_policy pg_policies;
  v_norm text;
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'active_tenant_ids'
  ) then
    raise exception 'SCY-10 precondition: a function public.active_tenant_ids already exists';
  end if;

  foreach v_table in array array['orders', 'clients'] loop
    select p.* into v_policy
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = v_table
      and p.policyname = v_table || '_select_member';
    if not found then
      raise exception 'SCY-10 precondition: policy %_select_member not found on public.%', v_table, v_table;
    end if;
    if v_policy.qual is null then
      raise exception 'SCY-10 precondition: policy %_select_member has no USING expression', v_table;
    end if;
    if v_policy.cmd is distinct from 'SELECT'
       or v_policy.permissive is distinct from 'PERMISSIVE'
       or v_policy.roles is distinct from array['authenticated']::name[]
       or v_policy.with_check is not null then
      raise exception 'SCY-10 precondition: unexpected command/type/roles of %_select_member (cmd=%, permissive=%, roles=%, with_check=%)',
        v_table, v_policy.cmd, v_policy.permissive, v_policy.roles, coalesce(v_policy.with_check, '<null>');
    end if;
    v_norm := regexp_replace(v_policy.qual, '[[:space:]()]', '', 'g');
    if v_norm is distinct from 'is_tenant_membertenant_id'
       and v_norm is distinct from 'public.is_tenant_membertenant_id' then
      raise exception 'SCY-10 precondition: unexpected definition of %_select_member: %', v_table, v_policy.qual;
    end if;
  end loop;
end
$$;

create function public.active_tenant_ids()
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

-- Poscondiciones: propiedades efectivas de la función y de las dos políticas.
do $$
declare
  v_fn pg_proc;
  v_grantees text[];
  v_table text;
  v_qual text;
begin
  select p.* into v_fn
  from pg_proc p
  where p.oid = 'public.active_tenant_ids()'::regprocedure;
  if pg_get_userbyid(v_fn.proowner) is distinct from 'postgres' then
    raise exception 'SCY-10 postcondition: owner of active_tenant_ids is %, expected postgres', pg_get_userbyid(v_fn.proowner);
  end if;
  if v_fn.prosecdef is distinct from true or v_fn.provolatile is distinct from 's' then
    raise exception 'SCY-10 postcondition: active_tenant_ids must be SECURITY DEFINER and STABLE';
  end if;
  if coalesce(v_fn.proconfig, '{}'::text[]) is distinct from array['search_path=""']::text[] then
    raise exception 'SCY-10 postcondition: unexpected search_path/config of active_tenant_ids: %', coalesce(v_fn.proconfig::text, '<null>');
  end if;
  select coalesce(array_agg(g.grantee order by g.grantee), '{}'::text[])
    into v_grantees
  from (
    select distinct case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end as grantee
    from aclexplode(coalesce(v_fn.proacl, acldefault('f', v_fn.proowner))) a
    where a.privilege_type = 'EXECUTE'
  ) g;
  if v_grantees is distinct from array['authenticated', 'postgres', 'service_role']::text[] then
    raise exception 'SCY-10 postcondition: effective EXECUTE grantees are %, expected authenticated, postgres, service_role', v_grantees;
  end if;
  foreach v_table in array array['orders', 'clients'] loop
    select p.qual into v_qual
    from pg_policies p
    where p.schemaname = 'public' and p.tablename = v_table and p.policyname = v_table || '_select_member';
    if coalesce(v_qual, '') not like '%active_tenant_ids%' then
      raise exception 'SCY-10 postcondition: %_select_member does not use active_tenant_ids: %', v_table, coalesce(v_qual, '<null>');
    end if;
  end loop;
end
$$;

commit;
