-- Local only. SCY-10: las políticas SELECT de orders y clients autorizan por
-- active_tenant_ids() evaluada una vez por sentencia, con resultado equivalente
-- a is_active_tenant_member(tenant_id). Cubre: equivalencia, aislamiento
-- multi-tenant, revocación de membresía y de tenant, permisos de la función,
-- políticas de escritura intactas y uso de InitPlan. Rollback-only.
begin;

create function pg_temp.ok(p boolean, label text) returns void language plpgsql as $$
begin
  if p is distinct from true then
    raise exception 'phase80 SCY-10: %', label;
  end if;
end $$;

create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
end $$;

do $$
declare
  -- usuarios: a = miembro activo de t1; b = t1 y t2 activos, t3 con membresía inactiva, t4 tenant inactivo;
  -- c = sin membresía; d = solo membresía inactiva en t1
  ua uuid := 'e8000000-0000-4000-8000-000000000001';
  ub uuid := 'e8000000-0000-4000-8000-000000000002';
  uc uuid := 'e8000000-0000-4000-8000-000000000003';
  ud uuid := 'e8000000-0000-4000-8000-000000000004';
  t1 uuid := 'e8000000-0000-4000-8000-000000000011';
  t2 uuid := 'e8000000-0000-4000-8000-000000000012';
  t3 uuid := 'e8000000-0000-4000-8000-000000000013';
  t4 uuid := 'e8000000-0000-4000-8000-000000000014';
  tids uuid[];
  users uuid[];
  names text[] := array['a', 'b', 'c', 'd', 'sin sesión'];
  st uuid;
  i integer;
  j integer;
  vis_o uuid[];
  vis_c uuid[];
  exp_o uuid[];
  exp_c uuid[];
  fixture_tenants uuid[];
  n_before bigint;
  n_after bigint;
  plan_line text;
  plan_text text;
  raised boolean;
begin
  tids := array[t1, t2, t3, t4];
  fixture_tenants := tids;
  users := array[ua, ub, uc, ud, null];

  for i in 1..4 loop
    insert into auth.users (id, email, raw_user_meta_data) values (users[i], 'phase80' || i || '@phase80.test', '{}');
    insert into public.profiles (id, full_name) values (users[i], 'Usuario phase80 ' || i);
  end loop;

  for i in 1..4 loop
    insert into public.tenants (id, name, slug, active)
      values (tids[i], 'phase80 t' || i, 'phase80t' || i, true);
    insert into public.order_statuses (id, tenant_id, name, code, active, sort_order, is_initial, is_ready, is_closed, is_cancelled)
      values (gen_random_uuid(), tids[i], 'Recibido', 'received', true, 1, true, false, false, false);
  end loop;

  insert into public.memberships (tenant_id, user_id, role, active) values
    (t1, ua, 'staff', true),
    (t1, ub, 'owner', true), (t2, ub, 'owner', true), (t3, ub, 'owner', true), (t4, ub, 'owner', true),
    (t1, ud, 'staff', true);

  -- Los triggers de actividad exigen sesión: los datos se crean como ub (propietario de los cuatro tenants).
  perform pg_temp.as_user(ub);
  for i in 1..4 loop
    select id into st from public.order_statuses where tenant_id = tids[i] and code = 'received';
    insert into public.clients (tenant_id, name, created_by)
      values (tids[i], 'Cliente phase80 t' || i || ' 1', ub), (tids[i], 'Cliente phase80 t' || i || ' 2', ub);
    insert into public.orders (tenant_id, title, status_id, created_by)
      values (tids[i], 'Pedido phase80 t' || i || ' 1', st, ub), (tids[i], 'Pedido phase80 t' || i || ' 2', st, ub), (tids[i], 'Pedido phase80 t' || i || ' 3', st, ub);
  end loop;
  -- t3: membresía de ub inactiva; t4: tenant inactivo; ud: membresía inactiva en t1.
  update public.memberships set active = false where tenant_id = t3 and user_id = ub;
  update public.memberships set active = false where tenant_id = t1 and user_id = ud;
  perform pg_temp.as_user(null);
  update public.tenants set active = false where id = t4;

  -- 1. Equivalencia con is_active_tenant_member para cada identidad (filas visibles por RLS frente a la definición).
  for j in 1..5 loop
    perform pg_temp.as_user(users[j]);
    reset role;
    select coalesce(array_agg(o.id order by o.id), '{}') into exp_o
      from public.orders o where o.tenant_id = any (fixture_tenants) and public.is_active_tenant_member(o.tenant_id);
    select coalesce(array_agg(c.id order by c.id), '{}') into exp_c
      from public.clients c where c.tenant_id = any (fixture_tenants) and public.is_active_tenant_member(c.tenant_id);
    set local role authenticated;
    select coalesce(array_agg(o.id order by o.id), '{}') into vis_o from public.orders o where o.tenant_id = any (fixture_tenants);
    select coalesce(array_agg(c.id order by c.id), '{}') into vis_c from public.clients c where c.tenant_id = any (fixture_tenants);
    reset role;
    perform pg_temp.ok(vis_o = exp_o, 'equivalencia orders (' || names[j] || ')');
    perform pg_temp.ok(vis_c = exp_c, 'equivalencia clients (' || names[j] || ')');
  end loop;

  -- 2. Aislamiento: cada identidad ve exactamente lo esperado.
  perform pg_temp.as_user(ua); set local role authenticated;
  perform pg_temp.ok((select count(*) from public.orders where tenant_id = any (fixture_tenants)) = 3, 'a ve 3 pedidos (solo t1)');
  perform pg_temp.ok((select count(*) from public.orders where tenant_id = t2) = 0, 'a no ve pedidos de t2');
  perform pg_temp.ok((select count(*) from public.clients where tenant_id = any (fixture_tenants)) = 2, 'a ve 2 clientes (solo t1)');
  reset role;
  perform pg_temp.as_user(ub); set local role authenticated;
  perform pg_temp.ok((select count(*) from public.orders where tenant_id = any (fixture_tenants)) = 6, 'b ve 6 pedidos (t1 y t2)');
  perform pg_temp.ok((select count(*) from public.orders where tenant_id in (t3, t4)) = 0, 'b no ve t3 (membresía inactiva) ni t4 (tenant inactivo)');
  perform pg_temp.ok((select count(*) from public.clients where tenant_id in (t3, t4)) = 0, 'b no ve clientes de t3 ni t4');
  reset role;
  perform pg_temp.as_user(uc); set local role authenticated;
  perform pg_temp.ok((select count(*) from public.orders where tenant_id = any (fixture_tenants)) = 0, 'c (sin membresía) no ve nada');
  reset role;
  perform pg_temp.as_user(ud); set local role authenticated;
  perform pg_temp.ok((select count(*) from public.orders where tenant_id = any (fixture_tenants)) = 0, 'd (membresía inactiva) no ve nada');
  reset role;

  -- 3. active_tenant_ids() devuelve exactamente los tenants con is_active_tenant_member.
  for j in 1..5 loop
    perform pg_temp.as_user(users[j]);
    perform pg_temp.ok(
      (select coalesce(array_agg(x order by x), '{}') from unnest(public.active_tenant_ids()) x where x = any (fixture_tenants))
      = (select coalesce(array_agg(t order by t), '{}') from unnest(fixture_tenants) t where public.is_active_tenant_member(t)),
      'active_tenant_ids = is_active_tenant_member (' || names[j] || ')');
  end loop;
  perform pg_temp.as_user(null);
  perform pg_temp.ok(public.active_tenant_ids() = '{}'::uuid[], 'sin sesión: active_tenant_ids vacío');

  -- 4. Revocación de membresía y de tenant, en la sentencia siguiente.
  perform pg_temp.as_user(ua); set local role authenticated;
  select count(*) into n_before from public.orders where tenant_id = t1;
  reset role;
  perform pg_temp.as_user(ub);
  update public.memberships set active = false where tenant_id = t1 and user_id = ua;
  perform pg_temp.as_user(ua); set local role authenticated;
  select count(*) into n_after from public.orders where tenant_id = t1;
  reset role;
  perform pg_temp.ok(n_before = 3 and n_after = 0, 'revocar la membresía deja a a sin pedidos de t1');
  perform pg_temp.as_user(ub);
  update public.memberships set active = true where tenant_id = t1 and user_id = ua;
  perform pg_temp.as_user(null);
  update public.tenants set active = false where id = t1;
  perform pg_temp.as_user(ua); set local role authenticated;
  select count(*) into n_after from public.orders where tenant_id = t1;
  perform pg_temp.ok(n_after = 0, 'desactivar el tenant oculta sus pedidos');
  select count(*) into n_after from public.clients where tenant_id = t1;
  perform pg_temp.ok(n_after = 0, 'desactivar el tenant oculta sus clientes');
  reset role;
  perform pg_temp.as_user(null);
  update public.tenants set active = true where id = t1;
  perform pg_temp.as_user(ua); set local role authenticated;
  perform pg_temp.ok((select count(*) from public.orders where tenant_id = t1) = 3, 'reactivar devuelve el acceso');
  reset role;

  -- 5. Permisos y forma de la función.
  perform pg_temp.ok(not has_function_privilege('anon', 'public.active_tenant_ids()', 'execute'), 'anon sin EXECUTE');
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.active_tenant_ids()', 'execute'), 'authenticated con EXECUTE');
  perform pg_temp.ok(has_function_privilege('service_role', 'public.active_tenant_ids()', 'execute'), 'service_role con EXECUTE');
  perform pg_temp.ok((select p.prosecdef and p.provolatile = 's' from pg_proc p where p.oid = 'public.active_tenant_ids()'::regprocedure), 'SECURITY DEFINER y STABLE');
  perform pg_temp.ok((select 'search_path=""' = any (p.proconfig) from pg_proc p where p.oid = 'public.active_tenant_ids()'::regprocedure), 'search_path vacío');
  perform pg_temp.ok(not exists (select 1 from pg_proc p where p.oid = 'public.active_tenant_ids()'::regprocedure and p.proacl::text ~ '(^|[{,])=X'), 'sin EXECUTE para PUBLIC');
  perform pg_temp.ok((select pg_get_userbyid(p.proowner) = 'postgres' from pg_proc p where p.oid = 'public.active_tenant_ids()'::regprocedure), 'propietario postgres');
  perform pg_temp.ok((select coalesce(p.proconfig, '{}') = array['search_path=""'] from pg_proc p where p.oid = 'public.active_tenant_ids()'::regprocedure), 'sin otra configuración que search_path vacío');
  perform pg_temp.ok((select array_agg(g.grantee order by g.grantee) = array['authenticated', 'postgres', 'service_role']
    from (select distinct case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end as grantee
          from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
          where p.oid = 'public.active_tenant_ids()'::regprocedure and a.privilege_type = 'EXECUTE') g),
    'ACL efectiva: EXECUTE solo para authenticated, postgres y service_role');

  -- 6. anon no lee orders ni clients.
  raised := false;
  begin
    set local role anon;
    perform count(*) from public.orders;
  exception when insufficient_privilege then raised := true;
  end;
  reset role;
  perform pg_temp.ok(raised, 'anon no puede leer orders');

  -- 7. Alcance: solo las dos políticas SELECT cambian; escritura y funciones heredadas intactas.
  perform pg_temp.ok((select count(*) from pg_policies where schemaname = 'public' and tablename = 'orders' and policyname = 'orders_select_member' and qual like '%active_tenant_ids%' and qual not like '%is_tenant_member%') = 1, 'orders_select_member usa active_tenant_ids');
  perform pg_temp.ok((select count(*) from pg_policies where schemaname = 'public' and tablename = 'clients' and policyname = 'clients_select_member' and qual like '%active_tenant_ids%' and qual not like '%is_tenant_member%') = 1, 'clients_select_member usa active_tenant_ids');
  perform pg_temp.ok((select array_agg(policyname order by policyname) from pg_policies where schemaname = 'public' and tablename = 'orders') = array['orders_insert_operator', 'orders_select_member', 'orders_update_operator']::name[], 'orders conserva exactamente sus tres políticas');
  perform pg_temp.ok((select array_agg(policyname order by policyname) from pg_policies where schemaname = 'public' and tablename = 'clients') = array['clients_insert_operator', 'clients_select_member', 'clients_update_operator']::name[], 'clients conserva exactamente sus tres políticas');
  perform pg_temp.ok(not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('orders', 'clients') and cmd <> 'SELECT' and (coalesce(qual, '') || coalesce(with_check, '')) like '%active_tenant_ids%'), 'las políticas de escritura no usan active_tenant_ids');
  perform pg_temp.ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'orders' and policyname = 'orders_update_operator' and qual like '%has_tenant_role%'), 'orders_update_operator intacta');
  perform pg_temp.ok((select prosrc from pg_proc where oid = 'public.is_tenant_member(uuid)'::regprocedure) like '%is_active_tenant_member%', 'is_tenant_member intacta');

  -- 8. InitPlan: la membresía se evalúa una vez por sentencia, no por fila.
  perform pg_temp.as_user(ua); set local role authenticated;
  plan_text := '';
  for plan_line in execute 'explain (costs off) select id from public.orders where title like ''Pedido phase80%''' loop
    plan_text := plan_text || plan_line || E'\n';
  end loop;
  reset role;
  perform pg_temp.ok(plan_text like '%InitPlan%', 'EXPLAIN de orders muestra InitPlan: ' || plan_text);
  perform pg_temp.ok(plan_text not like '%is_tenant_member%', 'EXPLAIN de orders no evalúa is_tenant_member por fila: ' || plan_text);
  perform pg_temp.as_user(ua); set local role authenticated;
  plan_text := '';
  for plan_line in execute 'explain (costs off) select id from public.clients where name like ''Cliente phase80%''' loop
    plan_text := plan_text || plan_line || E'\n';
  end loop;
  reset role;
  perform pg_temp.ok(plan_text like '%InitPlan%', 'EXPLAIN de clients muestra InitPlan: ' || plan_text);
end $$;

rollback;
