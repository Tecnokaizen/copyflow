-- ONB-05 / ONB-06 · expire_abandoned_checkout_attempts_v1 · phase75
-- Un intento abandonado caduca; los demás estados y los intentos vigentes no cambian;
-- el informe cuenta los tenants pending_billing antiguos sin tocarlos; solo service_role.

begin;

do $phase75$
declare
  v_t_old uuid := 'e7500000-0000-4000-8000-000000000011';
  v_t_creating uuid := 'e7500000-0000-4000-8000-000000000012';
  v_t_live uuid := 'e7500000-0000-4000-8000-000000000013';
  v_t_done uuid := 'e7500000-0000-4000-8000-000000000014';
  v_t_pending_old uuid := 'e7500000-0000-4000-8000-000000000015';
  v_t_pending_new uuid := 'e7500000-0000-4000-8000-000000000016';
  v_t_grace uuid := 'e7500000-0000-4000-8000-000000000017';
  v_a_grace uuid := 'e7500000-0000-4000-8000-0000000000a5';
  v_a_old uuid := 'e7500000-0000-4000-8000-0000000000a1';
  v_a_creating uuid := 'e7500000-0000-4000-8000-0000000000a2';
  v_a_live uuid := 'e7500000-0000-4000-8000-0000000000a3';
  v_a_done uuid := 'e7500000-0000-4000-8000-0000000000a4';
  v_result jsonb;
  v_before integer;
  v_status text;
  v_active_before integer;
begin
  insert into public.tenants (id, name, slug, active)
  values
    (v_t_old, 'Phase75 old open', 'phase75-old', true),
    (v_t_creating, 'Phase75 creating', 'phase75-creating', true),
    (v_t_live, 'Phase75 live open', 'phase75-live', true),
    (v_t_done, 'Phase75 completed', 'phase75-done', true),
    (v_t_grace, 'Phase75 grace window', 'phase75-grace', true);

  insert into public.tenants (id, name, slug, active, provisioning_state, created_at)
  values
    (v_t_pending_old, 'Phase75 pending old', 'phase75-pending-old', false, 'pending_billing', now() - interval '31 days'),
    (v_t_pending_new, 'Phase75 pending new', 'phase75-pending-new', false, 'pending_billing', now() - interval '10 days');

  insert into public.billing_checkout_attempts (
    id, tenant_id, provider, provider_session_id, status, plan_code,
    billing_interval, expires_at, created_at, updated_at
  ) values
    (v_a_old, v_t_old, 'stripe', 'cs_phase75_old', 'open', 'basic', 'month',
      now() - interval '3 days', now() - interval '4 days', now() - interval '4 days'),
    (v_a_creating, v_t_creating, 'stripe', null, 'creating', 'basic', 'month',
      now() - interval '2 days', now() - interval '3 days', now() - interval '3 days'),
    (v_a_live, v_t_live, 'stripe', 'cs_phase75_live', 'open', 'basic', 'month',
      now() + interval '20 hours', now() - interval '1 hour', now() - interval '1 hour'),
    (v_a_done, v_t_done, 'stripe', 'cs_phase75_done', 'completed', 'basic', 'month',
      now() - interval '3 days', now() - interval '4 days', now() - interval '4 days'),
    -- Past expires_at but inside the 2 minute grace: a payment can still be landing.
    (v_a_grace, v_t_grace, 'stripe', 'cs_phase75_grace', 'open', 'basic', 'month',
      now() - interval '30 seconds', now() - interval '1 day', now() - interval '1 day');

  select count(*) into v_active_before
  from public.billing_checkout_attempts where status in ('open', 'creating');

  -- ONB-05: an abandoned attempt expires; the others stay as they were.
  v_result := public.expire_abandoned_checkout_attempts_v1(1000, 30);

  select status into v_status from public.billing_checkout_attempts where id = v_a_old;
  if v_status <> 'expired' then
    raise exception 'phase75: abandoned open attempt must expire, got %', v_status;
  end if;
  select status into v_status from public.billing_checkout_attempts where id = v_a_creating;
  if v_status <> 'expired' then
    raise exception 'phase75: abandoned creating attempt must expire, got %', v_status;
  end if;
  select status into v_status from public.billing_checkout_attempts where id = v_a_live;
  if v_status <> 'open' then
    raise exception 'phase75: a current open attempt must not change, got %', v_status;
  end if;
  select status into v_status from public.billing_checkout_attempts where id = v_a_done;
  if v_status <> 'completed' then
    raise exception 'phase75: a completed attempt must not change, got %', v_status;
  end if;
  if (v_result ->> 'expired')::integer < 2 then
    raise exception 'phase75: the summary must count the expired attempts, got %', v_result;
  end if;

  -- Late payments. An attempt inside the grace window is left alone, so a payment that is
  -- completing right now still finds it open and marks it completed.
  select status into v_status from public.billing_checkout_attempts where id = v_a_grace;
  if v_status <> 'open' then
    raise exception 'phase75: an attempt inside the grace window must not expire, got %', v_status;
  end if;
  v_result := public.finalize_billing_checkout_attempt_v2(null, 'cs_phase75_grace', 'completed');
  if v_result ->> 'outcome' <> 'finalized' or v_result ->> 'status' <> 'completed' then
    raise exception 'phase75: a payment inside the grace window must complete the attempt, got %', v_result;
  end if;

  -- Once expired, a late checkout.session.completed is a no-op on the attempt (the webhook
  -- still syncs the subscription from Stripe): nothing raises and the row is not reopened.
  v_result := public.finalize_billing_checkout_attempt_v2(null, 'cs_phase75_old', 'completed');
  if v_result ->> 'outcome' <> 'noop' or v_result ->> 'reason' <> 'already_terminal' then
    raise exception 'phase75: a late completion of an expired attempt must be a noop, got %', v_result;
  end if;
  select status into v_status from public.billing_checkout_attempts where id = v_a_old;
  if v_status <> 'expired' then
    raise exception 'phase75: a late completion must not reopen the attempt, got %', v_status;
  end if;

  -- Idempotent: a second run expires nothing more.
  v_result := public.expire_abandoned_checkout_attempts_v1(1000, 30);
  if (v_result ->> 'expired')::integer <> 0 then
    raise exception 'phase75: second run must expire nothing, got %', v_result;
  end if;

  -- ONB-06: the report counts the old pending tenant and leaves tenants untouched.
  if (v_result ->> 'pending_billing_over_threshold')::integer < 1 then
    raise exception 'phase75: the old pending tenant must be counted, got %', v_result;
  end if;
  if not exists (
    select 1 from public.tenants
    where id = v_t_pending_old and slug = 'phase75-pending-old'
      and provisioning_state = 'pending_billing' and active = false
  ) then
    raise exception 'phase75: the report must not modify the pending tenant';
  end if;
  -- ONB-06 (D-12): a tenant inside the 30-day retention is not counted.
  if (public.expire_abandoned_checkout_attempts_v1(1000, 9) ->> 'pending_billing_over_threshold')::integer
     < (v_result ->> 'pending_billing_over_threshold')::integer + 1 then
    raise exception 'phase75: the 10-day pending tenant must only count below a 10-day threshold';
  end if;
  if (public.expire_abandoned_checkout_attempts_v1(1000) ->> 'pending_threshold_days')::integer <> 30 then
    raise exception 'phase75: default retention must be 30 days';
  end if;
  v_result := public.expire_abandoned_checkout_attempts_v1(1000, 365);
  select count(*) into v_before from public.tenants where id in (v_t_pending_old, v_t_pending_new);
  if v_before <> 2 then
    raise exception 'phase75: no tenant may be deleted by the report';
  end if;

  -- Service-only.
  if has_function_privilege('anon', 'public.expire_abandoned_checkout_attempts_v1(integer, integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.expire_abandoned_checkout_attempts_v1(integer, integer)', 'EXECUTE') then
    raise exception 'phase75: expire function must be service-only';
  end if;
  if not has_function_privilege('service_role', 'public.expire_abandoned_checkout_attempts_v1(integer, integer)', 'EXECUTE') then
    raise exception 'phase75: service_role must execute the expire function';
  end if;

  raise notice 'phase75_billing_expire_abandoned_checkouts_ok';
end;
$phase75$;

rollback;
