-- consolidate-tenant-entitlements · phase78 (BIL-13, BIL-21)
-- Lectura única de derechos efectivos: equivalencia exhaustiva con
-- tenant_has_feature y resolve_tenant_storage_capacity_v1 y aislamiento
-- multi-tenant. Solo rollback.
begin;

create function pg_temp.ok(p boolean, label text) returns void language plpgsql as $$
begin
  if p is distinct from true then
    raise exception 'phase78: %', label;
  end if;
end $$;

create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
end $$;

create function pg_temp.as_postgres() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- Compara la lectura única con los resolutores actuales para un tenant.
create function pg_temp.equivalent(p_tenant uuid) returns text language plpgsql as $$
declare
  v_read jsonb := public.resolve_tenant_entitlements_v1(p_tenant);
  v_code text;
  v_expected boolean;
  v_got boolean;
begin
  if v_read is null then
    return 'null read';
  end if;
  for v_code in select code from public.features order by code loop
    v_expected := public.tenant_has_feature(p_tenant, v_code);
    v_got := (v_read -> 'features' -> v_code ->> 'enabled')::boolean;
    if v_got is distinct from v_expected then
      return pg_catalog.format('%s: read %s, tenant_has_feature %s', v_code, v_got, v_expected);
    end if;
  end loop;
  if (select count(*) from pg_catalog.jsonb_object_keys(v_read -> 'features'))
     <> (select count(*) from public.features) then
    return 'feature set differs from public.features';
  end if;
  if v_read -> 'storage' is distinct from public.resolve_tenant_storage_capacity_v1(p_tenant) then
    return 'storage differs';
  end if;
  return 'ok';
end $$;

do $phase78$
declare
  t_none uuid := 'e7800000-0000-4000-8000-000000000001';
  t_basic uuid := 'e7800000-0000-4000-8000-000000000002';
  t_pro_override uuid := 'e7800000-0000-4000-8000-000000000003';
  t_trialing uuid := 'e7800000-0000-4000-8000-000000000004';
  t_past_due uuid := 'e7800000-0000-4000-8000-000000000005';
  t_canceled uuid := 'e7800000-0000-4000-8000-000000000006';
  t_inactive uuid := 'e7800000-0000-4000-8000-000000000007';
  t_live uuid := 'e7800000-0000-4000-8000-000000000008';
  t_override_off uuid := 'e7800000-0000-4000-8000-000000000009';
  u_a uuid := 'e7800000-0000-4000-8000-0000000000a1';
  u_b uuid := 'e7800000-0000-4000-8000-0000000000a2';
  u_gone uuid := 'e7800000-0000-4000-8000-0000000000a3';
  v_basic uuid;
  v_pro uuid;
  v_tenant uuid;
  v_result text;
  v_read jsonb;
  v_held_code text;
begin
  select id into v_basic from public.plans where code = 'basic';
  select id into v_pro from public.plans where code = 'pro';
  perform pg_temp.ok(v_basic is not null and v_pro is not null, 'catalog basic/pro missing');

  insert into public.tenants (id, name, slug, active) values
    (t_none, 'P78 none', 'p78-none', true),
    (t_basic, 'P78 basic', 'p78-basic', true),
    (t_pro_override, 'P78 pro override', 'p78-pro-override', true),
    (t_trialing, 'P78 trialing', 'p78-trialing', true),
    (t_past_due, 'P78 past due', 'p78-past-due', true),
    (t_canceled, 'P78 canceled', 'p78-canceled', true),
    (t_inactive, 'P78 inactive', 'p78-inactive', false),
    (t_live, 'P78 live', 'p78-live', true),
    (t_override_off, 'P78 override off', 'p78-override-off', true);

  insert into public.subscriptions (tenant_id, plan_id, provider, provider_subscription_id, status, livemode) values
    (t_basic, v_basic, 'stripe', 'sub_p78_basic', 'active', false),
    (t_pro_override, v_pro, 'stripe', 'sub_p78_pro', 'active', false),
    (t_trialing, v_basic, 'stripe', 'sub_p78_trial', 'trialing', false),
    (t_past_due, v_basic, 'stripe', 'sub_p78_pd', 'past_due', false),
    (t_canceled, v_pro, 'stripe', 'sub_p78_cancel', 'canceled', false),
    (t_inactive, v_basic, 'stripe', 'sub_p78_inactive', 'active', false),
    (t_live, v_pro, 'stripe', 'sub_p78_live', 'active', true),
    (t_override_off, v_basic, 'stripe', 'sub_p78_off', 'active', false);

  -- Overrides como SUR4 (habilitados sobre un plan) y uno deshabilitado.
  perform public.set_tenant_feature('p78-pro-override', 'order_sticky_notes', true, null);
  perform public.set_tenant_feature('p78-pro-override', 'order_work_sequence', true, null);
  perform public.set_tenant_feature('p78-pro-override', 'quotes', true, null);
  perform public.set_tenant_feature('p78-override-off', 'quotes', false, null);

  -- 3.4b · equivalencia exhaustiva: fixtures y todos los tenants existentes
  -- (incluidos SUR4 y demo si están sembrados).
  for v_tenant in select id from public.tenants order by id loop
    v_result := pg_temp.equivalent(v_tenant);
    perform pg_temp.ok(v_result = 'ok', 'equivalence ' || v_tenant || ': ' || v_result);
  end loop;

  -- 3.1 · override sobre plan
  v_read := public.resolve_tenant_entitlements_v1(t_pro_override);
  perform pg_temp.ok(
    v_read -> 'features' -> 'quotes' = '{"enabled": true, "source": "override"}'::jsonb,
    '3.1 override wins with source override'
  );
  perform pg_temp.ok(
    public.resolve_tenant_entitlements_v1(t_override_off) -> 'features' -> 'quotes'
      = '{"enabled": false, "source": "override"}'::jsonb,
    '3.1 disabling override wins over the plan'
  );

  -- 3.2 · función retenida
  select f.code into v_held_code
  from billing_private.feature_rollouts r join public.features f on f.id = r.feature_id
  where r.state = 'held'
    and exists (select 1 from public.plan_features pf where pf.feature_id = f.id and pf.plan_id = v_basic and pf.enabled)
  limit 1;
  if v_held_code is not null then
    perform pg_temp.ok(
      public.resolve_tenant_entitlements_v1(t_basic) -> 'features' -> v_held_code
        = '{"enabled": false, "source": "held"}'::jsonb,
      '3.2 held plan feature reports held'
    );
  end if;

  -- Plan, acceso y derechos estructurales
  v_read := public.resolve_tenant_entitlements_v1(t_basic);
  perform pg_temp.ok(v_read -> 'plan' ->> 'code' = 'basic' and v_read ->> 'access' = 'normal', 'basic plan and normal access');
  perform pg_temp.ok(v_read -> 'structural' = '["core_clients", "core_orders", "core_team"]'::jsonb, '3.9 structural rights listed');
  perform pg_temp.ok(
    public.resolve_tenant_entitlements_v1(t_inactive) ->> 'access' = 'inactive',
    'inactive tenant reports inactive access'
  );
  perform pg_temp.ok(public.resolve_tenant_entitlements_v1(t_past_due) -> 'plan' = 'null'::jsonb, 'past_due has no plan rights today (BIL-08)');
  perform pg_temp.ok(public.resolve_tenant_entitlements_v1(t_live) -> 'plan' ->> 'code' = 'pro', 'live subscription counts (no livemode filter)');
  perform pg_temp.ok(public.resolve_tenant_entitlements_v1(gen_random_uuid()) is null, 'unknown tenant returns null');

  -- 3.4c · aislamiento
  insert into auth.users (id, email, raw_user_meta_data) values
    (u_a, 'a@phase78.test', '{}'), (u_b, 'b@phase78.test', '{}'), (u_gone, 'gone@phase78.test', '{}');
  insert into public.profiles (id, full_name) values (u_a, 'A'), (u_b, 'B'), (u_gone, 'Gone');
  insert into public.memberships (tenant_id, user_id, role, active) values
    (t_pro_override, u_a, 'owner', true),
    (t_override_off, u_b, 'staff', true),
    (t_pro_override, u_gone, 'staff', false);

  perform pg_temp.as_user(u_a);
  set local role authenticated;
  perform pg_temp.ok(public.resolve_tenant_entitlements_v1(t_pro_override) is not null, '3.4 member reads its tenant');
  perform pg_temp.ok(public.resolve_tenant_entitlements_v1(t_override_off) is null, '3.4c member of A gets nothing from B');
  reset role;

  perform pg_temp.as_user(u_b);
  set local role authenticated;
  perform pg_temp.ok(
    public.resolve_tenant_entitlements_v1(t_override_off) -> 'features' -> 'quotes' ->> 'enabled' = 'false',
    '3.4c same plan, different overrides stay apart (B)'
  );
  reset role;
  perform pg_temp.as_user(u_a);
  set local role authenticated;
  perform pg_temp.ok(
    public.resolve_tenant_entitlements_v1(t_pro_override) -> 'features' -> 'quotes' ->> 'enabled' = 'true',
    '3.4c same plan, different overrides stay apart (A)'
  );
  reset role;

  perform pg_temp.as_user(u_gone);
  set local role authenticated;
  perform pg_temp.ok(public.resolve_tenant_entitlements_v1(t_pro_override) is null, '3.4c inactive membership gets nothing');
  reset role;

  perform pg_temp.as_user(null);
  set local role authenticated;
  perform pg_temp.ok(public.resolve_tenant_entitlements_v1(t_basic) is null, '3.4 no membership gets nothing');
  reset role;
  perform pg_temp.as_postgres();

  perform set_config('request.jwt.claim.role', 'service_role', true);
  set local role service_role;
  perform pg_temp.ok(public.resolve_tenant_entitlements_v1(t_basic) is not null, '3.4c service_role keeps operational access');
  reset role;
  perform pg_temp.as_postgres();

  perform pg_temp.ok(
    not has_function_privilege('anon', 'public.resolve_tenant_entitlements_v1(uuid)', 'execute'),
    '3.4c anon cannot execute'
  );

  raise notice 'phase78_tenant_entitlements_read_ok';
end;
$phase78$;

rollback;
