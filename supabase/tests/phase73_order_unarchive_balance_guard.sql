-- ORD-03 / ORD-07 · unarchive_order_v1 y archive_order_v2 con aviso de saldo · phase73
-- Run after 20261203110000_order_unarchive_balance_guard_v1.sql against local db reset.

begin;

do $phase73$
declare
  v_owner_a uuid := 'e7300000-0000-4000-8000-000000000001';
  v_admin_a uuid := 'e7300000-0000-4000-8000-000000000002';
  v_manager_a uuid := 'e7300000-0000-4000-8000-000000000003';
  v_staff_a uuid := 'e7300000-0000-4000-8000-000000000004';
  v_viewer_a uuid := 'e7300000-0000-4000-8000-000000000005';
  v_owner_b uuid := 'e7300000-0000-4000-8000-000000000006';
  v_tenant_a uuid := 'e7300000-0000-4000-8000-000000000011';
  v_tenant_b uuid := 'e7300000-0000-4000-8000-000000000012';
  v_status_initial_a uuid := 'e7300000-0000-4000-8000-000000000021';
  v_status_closed_a uuid := 'e7300000-0000-4000-8000-000000000022';
  v_service_a uuid := 'e7300000-0000-4000-8000-000000000031';
  v_o_pending uuid := 'e7300000-0000-4000-8000-000000000041';
  v_o_paid uuid := 'e7300000-0000-4000-8000-000000000042';
  v_o_nototal uuid := 'e7300000-0000-4000-8000-000000000043';
  v_o_confirm uuid := 'e7300000-0000-4000-8000-000000000044';
  v_o_open uuid := 'e7300000-0000-4000-8000-000000000045';
  v_sqlstate text;
  v_result jsonb;
  v_count integer;
  v_archived_at timestamptz;
  v_reference text;
  v_status uuid;
  v_version bigint;
  v_version_after bigint;
  v_payments_before integer;
  v_payments_after integer;
  v_logs_before integer;
begin
  -- Fixtures ------------------------------------------------------------
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token,
    email_change_token_new, email_change
  )
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
         u.email, crypt('pw', gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb,
         pg_catalog.jsonb_build_object('full_name', u.email), now(), now(), '', '', '', ''
  from (values
    (v_owner_a, 'owner-a@phase73.test'),
    (v_admin_a, 'admin-a@phase73.test'),
    (v_manager_a, 'manager-a@phase73.test'),
    (v_staff_a, 'staff-a@phase73.test'),
    (v_viewer_a, 'viewer-a@phase73.test'),
    (v_owner_b, 'owner-b@phase73.test')
  ) as u(id, email);

  insert into public.profiles (id, full_name) values
    (v_owner_a, 'Owner A'), (v_admin_a, 'Admin A'), (v_manager_a, 'Manager A'),
    (v_staff_a, 'Staff A'), (v_viewer_a, 'Viewer A'), (v_owner_b, 'Owner B');

  insert into public.tenants (id, name, slug, active) values
    (v_tenant_a, 'Tenant A Phase73', 'tenant-a-phase73', true),
    (v_tenant_b, 'Tenant B Phase73', 'tenant-b-phase73', true);

  insert into public.memberships (tenant_id, user_id, role, active) values
    (v_tenant_a, v_owner_a, 'owner', true),
    (v_tenant_a, v_admin_a, 'admin', true),
    (v_tenant_a, v_manager_a, 'manager', true),
    (v_tenant_a, v_staff_a, 'staff', true),
    (v_tenant_a, v_viewer_a, 'viewer', true),
    (v_tenant_b, v_owner_b, 'owner', true);

  perform set_config('request.jwt.claim.sub', v_owner_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';

  insert into public.order_statuses (
    id, tenant_id, name, code, active, sort_order,
    is_initial, is_ready, is_closed, is_cancelled
  ) values
    (v_status_initial_a, v_tenant_a, 'Recibido', 'received', true, 1, true, false, false, false),
    (v_status_closed_a, v_tenant_a, 'Entregado', 'delivered', true, 2, false, false, true, false);

  insert into public.services (id, tenant_id, name, active, sort_order) values
    (v_service_a, v_tenant_a, 'Servicio A', true, 1);

  insert into public.orders (id, tenant_id, title, service_id, status_id, created_by) values
    (v_o_pending, v_tenant_a, 'Con saldo', v_service_a, v_status_closed_a, v_owner_a),
    (v_o_paid, v_tenant_a, 'Cobrado', v_service_a, v_status_closed_a, v_owner_a),
    (v_o_nototal, v_tenant_a, 'Sin total', v_service_a, v_status_closed_a, v_owner_a),
    (v_o_confirm, v_tenant_a, 'Confirmado', v_service_a, v_status_closed_a, v_owner_a),
    (v_o_open, v_tenant_a, 'Abierto', v_service_a, v_status_initial_a, v_owner_a);

  perform public.set_order_total_amount(v_o_pending, '100.00', (select row_version::text from public.orders where id = v_o_pending));
  perform public.set_order_total_amount(v_o_paid, '100.00', (select row_version::text from public.orders where id = v_o_paid));
  perform public.set_order_total_amount(v_o_confirm, '50.00', (select row_version::text from public.orders where id = v_o_confirm));
  perform public.record_order_payment(v_o_pending, '40.00', now(), 'phase73-pending');
  perform public.record_order_payment(v_o_paid, '100.00', now(), 'phase73-paid');
  execute 'reset role';

  -- ORD-03 · pending balance without confirmation: nothing is archived ---------
  perform set_config('request.jwt.claim.sub', v_staff_a::text, true);
  execute 'set local role authenticated';
  v_result := public.archive_order_v2(v_o_pending, v_tenant_a);
  execute 'reset role';
  if v_result -> 'pending_balance' is null
     or (v_result -> 'pending_balance' ->> 'pending')::numeric <> 60
     or (v_result -> 'pending_balance' ->> 'collected')::numeric <> 40
     or (v_result -> 'pending_balance' ->> 'total')::numeric <> 100 then
    raise exception 'FAIL pending balance: expected total 100, collected 40, pending 60, got %', v_result;
  end if;
  select archived_at into v_archived_at from public.orders where id = v_o_pending;
  if v_archived_at is not null then
    raise exception 'FAIL pending balance without confirmation must not archive';
  end if;

  -- ORD-03 · no balance: archives without confirmation ------------------------
  perform set_config('request.jwt.claim.sub', v_staff_a::text, true);
  execute 'set local role authenticated';
  v_result := public.archive_order_v2(v_o_paid, v_tenant_a);
  execute 'reset role';
  if v_result -> 'order' is null or (v_result ->> 'replay')::boolean is not false then
    raise exception 'FAIL fully paid order must archive without confirmation, got %', v_result;
  end if;

  execute 'set local role authenticated';
  v_result := public.archive_order_v2(v_o_nototal, v_tenant_a);
  execute 'reset role';
  if v_result -> 'order' is null then
    raise exception 'FAIL order with undefined total has no balance and must archive, got %', v_result;
  end if;

  -- ORD-03 · confirmed pending balance archives -------------------------------
  execute 'set local role authenticated';
  v_result := public.archive_order_v2(v_o_confirm, v_tenant_a, true);
  v_result := public.archive_order_v2(v_o_pending, v_tenant_a, true);
  execute 'reset role';
  select archived_at into v_archived_at from public.orders where id = v_o_pending;
  if v_archived_at is null or (v_result ->> 'replay')::boolean is not false then
    raise exception 'FAIL confirmed pending balance must archive, got %', v_result;
  end if;

  -- ORD-03 · already archived is a replay before any balance check ------------
  execute 'set local role authenticated';
  v_result := public.archive_order_v2(v_o_pending, v_tenant_a);
  execute 'reset role';
  if (v_result ->> 'replay')::boolean is not true or v_result -> 'pending_balance' is not null then
    raise exception 'FAIL archive of an archived order must be a replay, got %', v_result;
  end if;

  -- ORD-03 · non terminal is still refused ------------------------------------
  v_sqlstate := null;
  begin
    execute 'set local role authenticated';
    perform public.archive_order_v2(v_o_open, v_tenant_a, true);
    execute 'reset role';
  exception when others then
    v_sqlstate := sqlstate;
    execute 'reset role';
  end;
  if v_sqlstate is distinct from '42501' then
    raise exception 'FAIL non terminal archive: expected 42501 got %', v_sqlstate;
  end if;

  -- ORD-07 · roles without permission cannot unarchive ------------------------
  declare
    v_actor uuid;
    v_denied text;
  begin
    foreach v_actor in array array[v_manager_a, v_staff_a, v_viewer_a, v_owner_b] loop
      v_denied := null;
      begin
        perform set_config('request.jwt.claim.sub', v_actor::text, true);
        execute 'set local role authenticated';
        perform public.unarchive_order_v1(v_o_pending, v_tenant_a);
        execute 'reset role';
      exception when others then
        v_denied := sqlstate;
        execute 'reset role';
      end;
      if v_denied is distinct from '42501' then
        raise exception 'FAIL unarchive by %: expected 42501 got %', v_actor, v_denied;
      end if;
    end loop;
  end;
  select archived_at into v_archived_at from public.orders where id = v_o_pending;
  if v_archived_at is null then
    raise exception 'FAIL a rejected unarchive must leave the order archived';
  end if;

  -- ORD-07 · admin unarchives; history is preserved ---------------------------
  select reference, status_id, row_version into v_reference, v_status, v_version
  from public.orders where id = v_o_pending;
  select count(*) into v_payments_before from public.order_payments where order_id = v_o_pending;
  select count(*) into v_logs_before from public.activity_log
  where entity_id = v_o_pending and action = 'order.archived';

  perform set_config('request.jwt.claim.sub', v_admin_a::text, true);
  execute 'set local role authenticated';
  v_result := public.unarchive_order_v1(v_o_pending, v_tenant_a);
  execute 'reset role';

  if (v_result ->> 'replay')::boolean is not false then
    raise exception 'FAIL first unarchive must not be a replay, got %', v_result;
  end if;
  select archived_at, row_version into v_archived_at, v_version_after
  from public.orders where id = v_o_pending;
  if v_archived_at is not null then
    raise exception 'FAIL unarchive must clear archived_at';
  end if;
  if v_version_after <= v_version then
    raise exception 'FAIL unarchive must bump row_version';
  end if;
  if (select reference from public.orders where id = v_o_pending) is distinct from v_reference
     or (select status_id from public.orders where id = v_o_pending) is distinct from v_status then
    raise exception 'FAIL unarchive must not change reference or status';
  end if;
  select count(*) into v_payments_after from public.order_payments where order_id = v_o_pending;
  if v_payments_after <> v_payments_before then
    raise exception 'FAIL unarchive must not change payments';
  end if;
  select count(*) into v_count from public.activity_log
  where entity_id = v_o_pending and action = 'order.archived';
  if v_count <> v_logs_before then
    raise exception 'FAIL unarchive must keep earlier activity';
  end if;
  select count(*) into v_count from public.activity_log
  where entity_id = v_o_pending and action = 'order.unarchived'
    and tenant_id = v_tenant_a and user_id = v_admin_a;
  if v_count <> 1 then
    raise exception 'FAIL unarchive must log exactly one order.unarchived, found %', v_count;
  end if;

  -- ORD-07 · repeated unarchive is a replay and logs nothing more -------------
  execute 'set local role authenticated';
  v_result := public.unarchive_order_v1(v_o_pending, v_tenant_a);
  execute 'reset role';
  if (v_result ->> 'replay')::boolean is not true then
    raise exception 'FAIL repeated unarchive must be a replay, got %', v_result;
  end if;
  select count(*) into v_count from public.activity_log
  where entity_id = v_o_pending and action = 'order.unarchived';
  if v_count <> 1 then
    raise exception 'FAIL a replay must not log again, found %', v_count;
  end if;

  -- ORD-07 · the order is editable again --------------------------------------
  execute 'set local role authenticated';
  perform public.set_order_total_amount(
    v_o_pending, '120.00', (select row_version::text from public.orders where id = v_o_pending));
  execute 'reset role';
  if (select total_amount from public.orders where id = v_o_pending) <> 120 then
    raise exception 'FAIL an unarchived order must accept edits again';
  end if;

  -- ORD-07 · owner may unarchive too ------------------------------------------
  perform set_config('request.jwt.claim.sub', v_owner_a::text, true);
  execute 'set local role authenticated';
  v_result := public.unarchive_order_v1(v_o_paid, v_tenant_a);
  execute 'reset role';
  select archived_at into v_archived_at from public.orders where id = v_o_paid;
  if v_archived_at is not null then
    raise exception 'FAIL owner must be able to unarchive';
  end if;

  -- Grants: client roles only ------------------------------------------------
  if has_function_privilege('anon', 'public.unarchive_order_v1(uuid, uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.archive_order_v2(uuid, uuid, boolean)', 'EXECUTE') then
    raise exception 'FAIL anon must not execute the new order RPCs';
  end if;
  if not has_function_privilege('authenticated', 'public.unarchive_order_v1(uuid, uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.archive_order_v2(uuid, uuid, boolean)', 'EXECUTE') then
    raise exception 'FAIL authenticated must execute the new order RPCs';
  end if;

  -- The previous RPC cannot be used to skip the balance guard ----------------
  -- v_o_pending was unarchived above and still owes 60.00; v_o_paid is settled.
  perform set_config('request.jwt.claim.sub', v_staff_a::text, true);
  execute 'set local role authenticated';
  select archived_at into v_archived_at from public.orders where id = v_o_pending;
  execute 'reset role';
  if v_archived_at is not null then
    raise exception 'FAIL fixture: v_o_pending must be unarchived here';
  end if;

  v_sqlstate := null;
  begin
    execute 'set local role authenticated';
    perform public.archive_order(v_o_pending, v_tenant_a);
    execute 'reset role';
  exception when others then
    v_sqlstate := sqlstate;
    execute 'reset role';
  end;
  if v_sqlstate is distinct from 'P0001' then
    raise exception 'FAIL archive_order with a pending balance must fail closed (P0001), got %', v_sqlstate;
  end if;
  select archived_at into v_archived_at from public.orders where id = v_o_pending;
  if v_archived_at is not null then
    raise exception 'FAIL archive_order with a pending balance must not archive';
  end if;
  if exists (
    select 1 from pg_catalog.pg_settings
    where name = 'app.order_write' and setting = 'validated'
  ) then
    raise exception 'FAIL the write marker must not survive a refused archive';
  end if;

  -- Same signature, no balance: behaves as before.
  execute 'set local role authenticated';
  v_result := public.archive_order(v_o_paid, v_tenant_a);
  execute 'reset role';
  if (v_result ->> 'replay')::boolean is not false
     or (v_result -> 'order' ->> 'archived_at') is null then
    raise exception 'FAIL archive_order without balance must archive, got %', v_result;
  end if;

  -- Undefined total has no balance: the old replay path keeps working.
  execute 'set local role authenticated';
  v_result := public.archive_order(v_o_nototal, v_tenant_a);
  execute 'reset role';
  if (v_result ->> 'replay')::boolean is not true then
    raise exception 'FAIL archive_order of an archived order must stay a replay, got %', v_result;
  end if;

  -- Its grants are unchanged: client roles only.
  if has_function_privilege('anon', 'public.archive_order(uuid, uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.archive_order(uuid, uuid)', 'EXECUTE') then
    raise exception 'FAIL archive_order grants must stay client-roles only';
  end if;

  raise notice 'phase73_order_unarchive_balance_guard_ok';
end;
$phase73$;

rollback;
