-- add-subscription-dunning-and-recovery · phase74 (BIL-10, BIL-11, BIL-17, BIL-18, BIL-19)
-- Cortesía desde el primer impago, idempotencia ante repetidos, desordenados y
-- reintentos, tabla de transiciones, bandera, avisos idempotentes y puerta de
-- Kiosk. Solo rollback.
begin;

create function pg_temp.ok(p boolean, label text) returns void language plpgsql as $$
begin
  if p is distinct from true then
    raise exception 'phase74: %', label;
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

-- Sincroniza como el webhook (evento con hora p_at).
create function pg_temp.sync(p_tenant uuid, p_sub text, p_status text, p_at timestamptz)
returns jsonb language plpgsql as $$
declare
  v_plan uuid;
begin
  select id into v_plan from public.plans where code = 'basic';
  return public.sync_billing_subscription_v1(
    p_tenant, v_plan, 'stripe', 'cus_' || p_sub, p_sub, p_status,
    now() - interval '1 day', now() + interval '29 days', false,
    pg_catalog.jsonb_build_object('stripe_event_id', 'evt_' || p_sub || '_' || p_status),
    p_at, null, false
  );
end $$;

create function pg_temp.access(p_tenant uuid) returns jsonb language sql as $$
  select public.resolve_tenant_billing_access_v1(p_tenant)
$$;

create function pg_temp.since(p_sub text) returns timestamptz language sql as $$
  select past_due_since from public.subscriptions where provider_subscription_id = p_sub
$$;

do $phase74$
declare
  t_grace uuid := 'e7400000-0000-4000-8000-000000000001';
  t_expired uuid := 'e7400000-0000-4000-8000-000000000002';
  t_unpaid uuid := 'e7400000-0000-4000-8000-000000000003';
  t_canceled uuid := 'e7400000-0000-4000-8000-000000000004';
  t_paused uuid := 'e7400000-0000-4000-8000-000000000005';
  t_incomplete uuid := 'e7400000-0000-4000-8000-000000000006';
  t_cancel_then_incomplete uuid := 'e7400000-0000-4000-8000-000000000007';
  t_internal uuid := 'e7400000-0000-4000-8000-000000000008';
  t_none uuid := 'e7400000-0000-4000-8000-000000000009';
  t_notice uuid := 'e7400000-0000-4000-8000-000000000010';
  u_owner uuid := 'e7400000-0000-4000-8000-0000000000a1';
  u_other uuid := 'e7400000-0000-4000-8000-0000000000a2';
  v_basic uuid;
  v_mvp uuid;
  v_t1 timestamptz := now() - interval '2 days';
  v_t2 timestamptz := now() - interval '1 day';
  v_res jsonb;
  v_state jsonb;
  v_sub uuid;
  v_notice_sub uuid;
  v_count integer;
  v_kiosk jsonb;
begin
  select id into v_basic from public.plans where code = 'basic';
  select id into v_mvp from public.plans where code = 'mvp';
  perform pg_temp.ok(v_basic is not null and v_mvp is not null, 'catalog basic/mvp missing');

  insert into public.tenants (id, name, slug, active) values
    (t_grace, 'P74 grace', 'p74-grace', true),
    (t_expired, 'P74 expired', 'p74-expired', true),
    (t_unpaid, 'P74 unpaid', 'p74-unpaid', true),
    (t_canceled, 'P74 canceled', 'p74-canceled', true),
    (t_paused, 'P74 paused', 'p74-paused', true),
    (t_incomplete, 'P74 incomplete', 'p74-incomplete', true),
    (t_cancel_then_incomplete, 'P74 cancel incomplete', 'p74-cancel-incomplete', true),
    (t_internal, 'P74 internal', 'p74-internal', true),
    (t_none, 'P74 none', 'p74-none', true),
    (t_notice, 'P74 notice', 'p74-notice', true);

  insert into auth.users (id, email, raw_user_meta_data) values
    (u_owner, 'owner@phase74.test', '{}'),
    (u_other, 'other@phase74.test', '{}');
  insert into public.profiles (id, full_name) values
    (u_owner, 'Owner P74'),
    (u_other, 'Other P74');
  insert into public.memberships (tenant_id, user_id, role, active) values
    (t_grace, u_owner, 'owner', true),
    (t_none, u_other, 'owner', true);

  -- Configuración por defecto (D-1) y bandera desactivada.
  perform pg_temp.ok(
    (select grace_days = 7 and pre_restriction_notice_hours = 48 and enforcement_enabled = false
     from billing_private.dunning_settings where id),
    'default settings 7 days / 48 h / enforcement off'
  );

  -- -------------------------------------------------------------------------
  -- BIL-10 · primer impago, reintento, repetido, desordenado
  -- -------------------------------------------------------------------------
  perform pg_temp.sync(t_grace, 'sub_p74_grace', 'active', now() - interval '10 days');
  perform pg_temp.ok(pg_temp.since('sub_p74_grace') is null, '4.1 active has no past_due_since');

  perform pg_temp.sync(t_grace, 'sub_p74_grace', 'past_due', v_t1);
  perform pg_temp.ok(pg_temp.since('sub_p74_grace') = v_t1, '4.1 first failure records the event time');

  -- Nuevo intento de cobro fallido (otro evento posterior, sigue past_due).
  perform pg_temp.sync(t_grace, 'sub_p74_grace', 'past_due', v_t2);
  perform pg_temp.ok(pg_temp.since('sub_p74_grace') = v_t1, '4.2 retry keeps past_due_since');

  -- Mismo evento entregado otra vez (misma hora): no cambia nada.
  perform pg_temp.sync(t_grace, 'sub_p74_grace', 'past_due', v_t2);
  perform pg_temp.ok(pg_temp.since('sub_p74_grace') = v_t1, '4.3 repeated event keeps past_due_since');

  -- Evento desordenado: un active anterior al último aplicado es stale.
  v_res := pg_temp.sync(t_grace, 'sub_p74_grace', 'active', v_t1 + interval '1 hour');
  perform pg_temp.ok((v_res ->> 'stale')::boolean, '4.4 older event is stale');
  perform pg_temp.ok(
    (select status = 'past_due' from public.subscriptions where provider_subscription_id = 'sub_p74_grace')
      and pg_temp.since('sub_p74_grace') = v_t1,
    '4.4 stale event changes neither status nor past_due_since'
  );

  -- Escritura directa que intenta reiniciar el episodio: el trigger lo impide.
  update public.subscriptions set past_due_since = now()
  where provider_subscription_id = 'sub_p74_grace';
  perform pg_temp.ok(pg_temp.since('sub_p74_grace') = v_t1, '4.2 direct write cannot restart the episode');

  v_state := pg_temp.access(t_grace);
  perform pg_temp.ok(v_state ->> 'state' = 'grace' and v_state ->> 'reason' = 'past_due', '4.1 within grace');
  perform pg_temp.ok(
    (v_state ->> 'grace_ends_at')::timestamptz = v_t1 + interval '7 days',
    '4.1 grace ends 7 days after the first failure'
  );

  -- Cortesía configurable: recalcula el fin sin mover past_due_since.
  update billing_private.dunning_settings set grace_days = 1 where id;
  v_state := pg_temp.access(t_grace);
  perform pg_temp.ok(
    v_state ->> 'state' = 'restricted' and v_state ->> 'reason' = 'grace_expired'
      and (v_state ->> 'grace_ends_at')::timestamptz = v_t1 + interval '1 day'
      and pg_temp.since('sub_p74_grace') = v_t1,
    '4.5 changing grace_days recomputes the end only'
  );
  update billing_private.dunning_settings set grace_days = 7 where id;

  -- -------------------------------------------------------------------------
  -- BIL-11 · cortesía vencida y recuperación
  -- -------------------------------------------------------------------------
  perform pg_temp.sync(t_expired, 'sub_p74_expired', 'active', now() - interval '20 days');
  perform pg_temp.sync(t_expired, 'sub_p74_expired', 'past_due', now() - interval '8 days');
  v_state := pg_temp.access(t_expired);
  perform pg_temp.ok(v_state ->> 'state' = 'restricted' and v_state ->> 'reason' = 'grace_expired', '4.6 expired grace restricts');
  perform pg_temp.ok(not (v_state ->> 'enforced')::boolean, '4.6 enforcement reported off');

  perform pg_temp.sync(t_expired, 'sub_p74_expired', 'active', now());
  v_state := pg_temp.access(t_expired);
  perform pg_temp.ok(
    v_state ->> 'state' = 'normal' and pg_temp.since('sub_p74_expired') is null,
    '4.7 payment restores normal access and clears past_due_since'
  );

  -- -------------------------------------------------------------------------
  -- BIL-17 · transiciones
  -- -------------------------------------------------------------------------
  perform pg_temp.sync(t_unpaid, 'sub_p74_unpaid', 'active', now() - interval '5 days');
  perform pg_temp.sync(t_unpaid, 'sub_p74_unpaid', 'past_due', now() - interval '3 days');
  perform pg_temp.sync(t_unpaid, 'sub_p74_unpaid', 'unpaid', now() - interval '2 days');
  v_state := pg_temp.access(t_unpaid);
  perform pg_temp.ok(
    v_state ->> 'state' = 'restricted' and v_state ->> 'reason' = 'unpaid'
      and pg_temp.since('sub_p74_unpaid') = now() - interval '3 days',
    '4.9 unpaid restricts at once and keeps past_due_since'
  );

  perform pg_temp.sync(t_canceled, 'sub_p74_canceled', 'active', now() - interval '40 days');
  perform pg_temp.sync(t_canceled, 'sub_p74_canceled', 'canceled', now() - interval '1 day');
  perform pg_temp.ok(pg_temp.access(t_canceled) ->> 'state' = 'restricted', '4.10 canceled latest restricts');

  perform pg_temp.sync(t_paused, 'sub_p74_paused', 'active', now() - interval '40 days');
  perform pg_temp.sync(t_paused, 'sub_p74_paused', 'paused', now() - interval '1 day');
  perform pg_temp.ok(pg_temp.access(t_paused) ->> 'reason' = 'paused'
    and pg_temp.access(t_paused) ->> 'state' = 'restricted', '4.10 paused restricts');

  perform pg_temp.sync(t_incomplete, 'sub_p74_incomplete', 'incomplete', now());
  v_state := pg_temp.access(t_incomplete);
  perform pg_temp.ok(
    v_state ->> 'state' = 'normal' and v_state ->> 'reason' = 'incomplete_onboarding',
    '4.12 incomplete only is normal (onboarding gate decides)'
  );

  perform pg_temp.sync(t_cancel_then_incomplete, 'sub_p74_ci_old', 'active', now() - interval '60 days');
  perform pg_temp.sync(t_cancel_then_incomplete, 'sub_p74_ci_old', 'canceled', now() - interval '30 days');
  insert into public.subscriptions (tenant_id, plan_id, provider, provider_subscription_id, status, created_at)
  values (t_cancel_then_incomplete, v_basic, 'stripe', 'sub_p74_ci_new', 'incomplete', now());
  perform pg_temp.ok(
    pg_temp.access(t_cancel_then_incomplete) ->> 'reason' = 'canceled',
    '4.10 an abandoned incomplete does not hide a cancellation'
  );

  insert into public.subscriptions (tenant_id, plan_id, provider, provider_subscription_id, status, created_at)
  values (t_internal, v_basic, 'stripe', 'sub_p74_internal_old', 'canceled', now() - interval '30 days');
  insert into public.subscriptions (tenant_id, plan_id, provider, status)
  values (t_internal, v_mvp, 'internal', 'active');
  perform pg_temp.ok(pg_temp.access(t_internal) ->> 'state' = 'normal', '4.11 current internal subscription is normal');

  perform pg_temp.ok(
    pg_temp.access(t_none) ->> 'state' = 'normal' and pg_temp.access(t_none) ->> 'reason' = 'no_subscription',
    'tenant without subscriptions is normal'
  );

  -- -------------------------------------------------------------------------
  -- Acceso a la lectura: membresía, anon y tablas privadas
  -- -------------------------------------------------------------------------
  perform pg_temp.as_user(u_owner);
  set local role authenticated;
  perform pg_temp.ok(pg_temp.access(t_grace) ->> 'state' = 'grace', 'member reads its tenant state');
  perform pg_temp.ok(pg_temp.access(t_expired) is null, 'non member gets nothing');
  reset role;
  perform pg_temp.as_postgres();

  perform pg_temp.ok(
    not has_function_privilege('anon', 'public.resolve_tenant_billing_access_v1(uuid)', 'execute'),
    'anon cannot read the access state'
  );
  perform pg_temp.ok(
    not has_function_privilege('authenticated', 'public.claim_dunning_notification_v1(uuid,text)', 'execute')
      and not has_function_privilege('authenticated', 'public.finish_dunning_notification_v1(uuid,boolean,text,text)', 'execute')
      and not has_function_privilege('authenticated', 'public.list_due_restriction_notices_v1(integer)', 'execute'),
    'notification RPCs are service-only'
  );
  perform pg_temp.ok(
    not has_table_privilege('authenticated', 'billing_private.dunning_settings', 'select')
      and not has_table_privilege('service_role', 'billing_private.dunning_settings', 'update')
      and not has_table_privilege('authenticated', 'billing_private.dunning_notifications', 'select'),
    'private tables are not exposed'
  );

  -- -------------------------------------------------------------------------
  -- Bandera desactivada: nada se bloquea ni se avisa (BIL-11, BIL-18)
  -- -------------------------------------------------------------------------
  select id into v_sub from public.subscriptions where provider_subscription_id = 'sub_p74_grace';
  v_res := public.claim_dunning_notification_v1(v_sub, 'payment_failed');
  perform pg_temp.ok(v_res ->> 'reason' = 'enforcement_off', '4.8 no notice with enforcement off');
  perform pg_temp.ok(not billing_private.tenant_entries_blocked_v1(t_canceled), '4.8 nothing blocked with enforcement off');
  select count(*) into v_count from public.list_due_restriction_notices_v1(100);
  perform pg_temp.ok(v_count = 0, 'no due notices with enforcement off');

  -- -------------------------------------------------------------------------
  -- Bandera activada (solo dentro de esta transacción)
  -- -------------------------------------------------------------------------
  update billing_private.dunning_settings set enforcement_enabled = true where id;
  perform pg_temp.ok(billing_private.tenant_entries_blocked_v1(t_canceled), 'restricted tenant blocked with enforcement on');
  perform pg_temp.ok(not billing_private.tenant_entries_blocked_v1(t_grace), 'grace tenant not blocked');

  -- BIL-18 · aviso de impago, una vez por episodio
  v_res := public.claim_dunning_notification_v1(v_sub, 'payment_failed');
  perform pg_temp.ok(
    (v_res ->> 'claimed')::boolean
      and (v_res ->> 'episode_started_at')::timestamptz = v_t1
      and v_res -> 'recipients' = '["owner@phase74.test"]'::jsonb,
    '4.13 first impago notice claimed for the owner'
  );
  perform pg_temp.ok(
    public.finish_dunning_notification_v1((v_res ->> 'notification_id')::uuid, true, 'msg_p74', null),
    'notice marked sent'
  );
  v_res := public.claim_dunning_notification_v1(v_sub, 'payment_failed');
  perform pg_temp.ok(
    not (v_res ->> 'claimed')::boolean and v_res ->> 'reason' = 'already_claimed',
    '4.14 repeated claim sends nothing'
  );
  perform pg_temp.sync(t_grace, 'sub_p74_grace', 'past_due', now());
  v_res := public.claim_dunning_notification_v1(v_sub, 'payment_failed');
  perform pg_temp.ok(not (v_res ->> 'claimed')::boolean, '4.14 retry event does not open a new notice');

  -- BIL-18 · aviso previo a la restricción (ventana de 48 h)
  perform pg_temp.sync(t_notice, 'sub_p74_notice', 'active', now() - interval '20 days');
  perform pg_temp.sync(t_notice, 'sub_p74_notice', 'past_due', now() - interval '6 days');
  select count(*) into v_count
  from public.list_due_restriction_notices_v1(100) d
  join public.subscriptions s on s.id = d.subscription_id
  where s.provider_subscription_id = 'sub_p74_notice'
    and d.grace_ends_at = now() - interval '6 days' + interval '7 days';
  perform pg_temp.ok(v_count = 1, '4.15 subscription inside the notice window is due');
  select count(*) into v_count
  from public.list_due_restriction_notices_v1(100) d
  where d.subscription_id = v_sub;
  perform pg_temp.ok(v_count = 0, '4.15 subscription outside the window is not due');
  select id into v_notice_sub from public.subscriptions where provider_subscription_id = 'sub_p74_notice';
  v_res := public.claim_dunning_notification_v1(v_notice_sub, 'restriction_imminent');
  perform pg_temp.ok((v_res ->> 'claimed')::boolean, '4.15 restriction notice claimed');
  select count(*) into v_count
  from public.list_due_restriction_notices_v1(100) d
  join public.subscriptions s on s.id = d.subscription_id
  where s.provider_subscription_id = 'sub_p74_notice';
  perform pg_temp.ok(v_count = 0, '4.15 claimed restriction notice is no longer due');

  -- BIL-18 · fallo de envío: no se reintenta antes de 10 minutos
  perform public.finish_dunning_notification_v1((v_res ->> 'notification_id')::uuid, false, null, 'provider down');
  v_res := public.claim_dunning_notification_v1(v_notice_sub, 'restriction_imminent');
  perform pg_temp.ok(not (v_res ->> 'claimed')::boolean, 'failed notice is not reclaimed at once');

  -- BIL-18 · recuperación: un aviso, solo tras un aviso de impago enviado
  perform pg_temp.sync(t_grace, 'sub_p74_grace', 'active', now() + interval '1 minute');
  v_res := public.claim_dunning_notification_v1(v_sub, 'service_restored');
  perform pg_temp.ok(
    (v_res ->> 'claimed')::boolean and (v_res ->> 'episode_started_at')::timestamptz = v_t1,
    '4.16 service restored notice for the closed episode'
  );
  v_res := public.claim_dunning_notification_v1(v_sub, 'service_restored');
  perform pg_temp.ok(not (v_res ->> 'claimed')::boolean, '4.16 service restored only once');
  select id into v_sub from public.subscriptions where provider_subscription_id = 'sub_p74_expired';
  v_res := public.claim_dunning_notification_v1(v_sub, 'service_restored');
  perform pg_temp.ok(
    v_res ->> 'reason' = 'no_open_notice',
    '4.16 no restored notice without a previous impago notice'
  );

  -- -------------------------------------------------------------------------
  -- BIL-19 · Kiosk de un tenant restringido
  -- -------------------------------------------------------------------------
  v_kiosk := public.submit_kiosk_order(
    'p74-canceled', 'client', 0, 'submit', 'binding', 'signature',
    gen_random_uuid(), gen_random_uuid(), 'Pedido', gen_random_uuid(),
    'Nombre', 'a@b.test', '600000000', '<p>x</p>', 'x', null, null
  );
  perform pg_temp.ok(v_kiosk ->> 'status' = 'unavailable', '4.17 Kiosk rejects a restricted tenant');
  select count(*) into v_count from public.orders where tenant_id = t_canceled;
  perform pg_temp.ok(v_count = 0, '4.17 no order created');

  -- Un tenant normal llega a la validación habitual (binding inválido → not_found).
  v_kiosk := public.submit_kiosk_order(
    'p74-grace', 'client', 0, 'submit', 'binding', 'signature',
    gen_random_uuid(), gen_random_uuid(), 'Pedido', gen_random_uuid(),
    'Nombre', 'a@b.test', '600000000', '<p>x</p>', 'x', null, null
  );
  perform pg_temp.ok(v_kiosk ->> 'status' = 'not_found', '4.18 normal tenant reaches the regular Kiosk validation');

  update billing_private.dunning_settings set enforcement_enabled = false where id;
  v_kiosk := public.submit_kiosk_order(
    'p74-canceled', 'client', 0, 'submit', 'binding', 'signature',
    gen_random_uuid(), gen_random_uuid(), 'Pedido', gen_random_uuid(),
    'Nombre', 'a@b.test', '600000000', '<p>x</p>', 'x', null, null
  );
  perform pg_temp.ok(v_kiosk ->> 'status' = 'not_found', 'enforcement off: the Kiosk gate lets the call through');

  raise notice 'phase74_billing_dunning_grace_ok';
end;
$phase74$;

rollback;
