-- add-subscription-dunning-and-recovery · migración A (aditiva)
-- BIL-10, BIL-11, BIL-17, BIL-18, BIL-19 · decisiones comerciales D-1…D-4 (SDD-038, 02/12/2026).
--
-- Qué añade:
--   1. subscriptions.past_due_since, mantenida por un trigger (BD, no webhook).
--   2. billing_private.dunning_settings: cortesía (7 días), ventana del aviso
--      previo (48 h) y la bandera enforcement_enabled, DESACTIVADA.
--   3. billing_private.billing_access_state_v1: tabla de transiciones (pura).
--   4. resolve_tenant_billing_access_v1: estado de acceso derivado (normal,
--      grace, restricted), nunca almacenado.
--   5. billing_private.dunning_notifications + RPC de reserva idempotente.
--   6. Puerta de Kiosk en el envoltorio public.submit_kiosk_order.
--
-- Con enforcement_enabled = false nada cambia para los clientes: el estado se
-- calcula, ninguna puerta bloquea y ningún aviso se reserva.
-- Rollback: supabase/rollbacks/20261204100000_billing_dunning_grace_v1.sql.
-- Aplicar en Production exige autorización independiente y backup B1.3 < 2 h.
-- Activar la bandera es una acción comercial con autorización propia.

-- ---------------------------------------------------------------------------
-- 1. past_due_since (BIL-10)
-- ---------------------------------------------------------------------------
alter table public.subscriptions
  add column if not exists past_due_since timestamptz;

comment on column public.subscriptions.past_due_since is
  'Inicio del episodio de impago (primer pago fallido). Lo mantiene billing_private.tg_subscriptions_past_due_since: se fija al entrar en past_due o unpaid, no se mueve con reintentos ni eventos repetidos, y se limpia al volver a active o trialing.';

create or replace function billing_private.tg_subscriptions_past_due_since()
  returns trigger
  language plpgsql
  set search_path to ''
  as $function$
begin
  if new.status = any (array['active', 'trialing']::text[]) then
    -- Recuperación: el episodio termina.
    new.past_due_since := null;
  elsif new.status = any (array['past_due', 'unpaid']::text[]) then
    if tg_op = 'UPDATE' and old.past_due_since is not null then
      -- Reintento, evento repetido o reenvío: el episodio no se reinicia.
      new.past_due_since := old.past_due_since;
    else
      new.past_due_since := coalesce(
        new.past_due_since,
        new.provider_event_created_at,
        pg_catalog.now()
      );
    end if;
  elsif tg_op = 'UPDATE' then
    -- canceled, paused, incomplete: se conserva el inicio del episodio.
    new.past_due_since := old.past_due_since;
  end if;

  return new;
end;
$function$;

comment on function billing_private.tg_subscriptions_past_due_since() is
  'Trigger BEFORE INSERT/UPDATE de subscriptions: mantiene past_due_since (BIL-10). Los eventos stale nunca llegan aquí porque sync_billing_subscription_v1 los descarta antes de escribir.';

revoke all on function billing_private.tg_subscriptions_past_due_since()
  from public, anon, authenticated, service_role;

drop trigger if exists subscriptions_past_due_since on public.subscriptions;
create trigger subscriptions_past_due_since
  before insert or update on public.subscriptions
  for each row execute function billing_private.tg_subscriptions_past_due_since();

-- Filas ya en impago (ninguna en Production el 02/12/2026): episodio desde el
-- último evento conocido.
update public.subscriptions s
set past_due_since = coalesce(s.provider_event_created_at, s.updated_at, pg_catalog.now())
where s.status = any (array['past_due', 'unpaid']::text[])
  and s.past_due_since is null;

-- ---------------------------------------------------------------------------
-- 2. Configuración (D-1) y bandera (D-2), fila única
-- ---------------------------------------------------------------------------
create table if not exists billing_private.dunning_settings (
  id boolean primary key default true check (id),
  grace_days integer not null default 7 check (grace_days between 1 and 60),
  pre_restriction_notice_hours integer not null default 48
    check (pre_restriction_notice_hours between 1 and 336),
  enforcement_enabled boolean not null default false,
  updated_by text not null default 'migration 20261204100000',
  updated_at timestamptz not null default pg_catalog.now()
);

alter table billing_private.dunning_settings enable row level security;
revoke all on table billing_private.dunning_settings
  from public, anon, authenticated, service_role;

comment on table billing_private.dunning_settings is
  'Política de impagos (SDD-038): grace_days (D-1, 7), pre_restriction_notice_hours (aviso previo, 48) y enforcement_enabled (bandera; false hasta autorización de Ruben). Fila única.';

insert into billing_private.dunning_settings (id) values (true)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Tabla de transiciones (BIL-17), pura
-- ---------------------------------------------------------------------------
create or replace function billing_private.billing_access_state_v1(
  p_status text,
  p_provider text,
  p_past_due_since timestamptz,
  p_now timestamptz,
  p_grace_days integer
)
  returns jsonb
  language plpgsql
  immutable
  set search_path to ''
  as $function$
declare
  v_grace_end timestamptz;
begin
  if p_status is null then
    return pg_catalog.jsonb_build_object('state', 'normal', 'reason', 'no_subscription');
  end if;

  if p_status = any (array['active', 'trialing']::text[]) then
    return pg_catalog.jsonb_build_object('state', 'normal', 'reason', p_status);
  end if;

  if p_status = 'past_due' and p_provider is distinct from 'stripe' then
    -- Suscripción vigente no Stripe (interna, piloto): fuera del impago.
    return pg_catalog.jsonb_build_object('state', 'normal', 'reason', 'internal_current');
  end if;

  if p_status = 'past_due' then
    v_grace_end := coalesce(p_past_due_since, p_now)
      + pg_catalog.make_interval(days => greatest(coalesce(p_grace_days, 7), 1));
    if p_now < v_grace_end then
      return pg_catalog.jsonb_build_object(
        'state', 'grace', 'reason', 'past_due', 'grace_ends_at', v_grace_end
      );
    end if;
    return pg_catalog.jsonb_build_object(
      'state', 'restricted', 'reason', 'grace_expired', 'grace_ends_at', v_grace_end
    );
  end if;

  if p_status = any (array['unpaid', 'canceled', 'paused']::text[]) then
    return pg_catalog.jsonb_build_object('state', 'restricted', 'reason', p_status);
  end if;

  if p_status = 'incomplete' then
    return pg_catalog.jsonb_build_object('state', 'normal', 'reason', 'incomplete_onboarding');
  end if;

  return pg_catalog.jsonb_build_object('state', 'normal', 'reason', 'unknown_status');
end;
$function$;

comment on function billing_private.billing_access_state_v1(text, text, timestamptz, timestamptz, integer) is
  'Tabla de transiciones BIL-17 (SDD-038). Pura: misma entrada, misma salida.';

revoke all on function billing_private.billing_access_state_v1(text, text, timestamptz, timestamptz, integer)
  from public, anon, authenticated, service_role;

-- Estado de un tenant sin comprobar llamador (uso interno de otras funciones).
create or replace function billing_private.tenant_billing_access_v1(p_tenant_id uuid)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path to ''
  as $function$
declare
  v_settings billing_private.dunning_settings%rowtype;
  v_ref public.subscriptions%rowtype;
  v_state jsonb;
begin
  select * into v_settings from billing_private.dunning_settings where id;
  if not found then
    v_settings.grace_days := 7;
    v_settings.pre_restriction_notice_hours := 48;
    v_settings.enforcement_enabled := false;
  end if;

  -- Fila de referencia: la vigente (como mucho una:
  -- subscriptions_one_current_per_tenant_idx); si no, la más reciente que no
  -- sea incomplete, para que un checkout abandonado no tape una cancelación;
  -- si solo hay incomplete, esa.
  select * into v_ref
  from public.subscriptions s
  where s.tenant_id = p_tenant_id
    and s.status = any (array['trialing', 'active', 'past_due']::text[])
  order by s.created_at desc
  limit 1;

  if not found then
    select * into v_ref
    from public.subscriptions s
    where s.tenant_id = p_tenant_id
    order by (s.status = 'incomplete'), s.created_at desc
    limit 1;
  end if;

  v_state := billing_private.billing_access_state_v1(
    v_ref.status, v_ref.provider, v_ref.past_due_since, pg_catalog.now(), v_settings.grace_days
  );

  return v_state || pg_catalog.jsonb_build_object(
    'enforced', v_settings.enforcement_enabled,
    'subscription_id', v_ref.id,
    'status', v_ref.status,
    'past_due_since', v_ref.past_due_since,
    'grace_days', v_settings.grace_days,
    'pre_restriction_notice_hours', v_settings.pre_restriction_notice_hours
  );
end;
$function$;

comment on function billing_private.tenant_billing_access_v1(uuid) is
  'Estado de acceso por facturación de un tenant (BIL-17), sin comprobar al llamador. Solo para funciones internas.';

revoke all on function billing_private.tenant_billing_access_v1(uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Lectura pública del estado (BIL-11, BIL-17)
-- ---------------------------------------------------------------------------
create or replace function public.resolve_tenant_billing_access_v1(p_tenant_id uuid)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path to ''
  as $function$
declare
  v_role text := coalesce(auth.role(), '');
begin
  -- Mismo criterio que tenant_has_feature: authenticated solo con membresía
  -- activa en el tenant; service_role y sesiones directas de plataforma, sí.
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

  if p_tenant_id is null then
    return null;
  end if;

  return billing_private.tenant_billing_access_v1(p_tenant_id);
end;
$function$;

comment on function public.resolve_tenant_billing_access_v1(uuid) is
  'Estado de acceso por facturación (normal, grace, restricted) con motivo, fin de cortesía y bandera enforced. Derivado, nunca almacenado (BIL-17). NULL sin membresía activa.';

revoke all on function public.resolve_tenant_billing_access_v1(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.resolve_tenant_billing_access_v1(uuid)
  to authenticated, service_role;

-- Puerta de entradas operativas: true solo con la bandera activada y el
-- tenant restringido.
create or replace function billing_private.tenant_entries_blocked_v1(p_tenant_id uuid)
  returns boolean
  language plpgsql
  stable
  security definer
  set search_path to ''
  as $function$
declare
  v_state jsonb;
begin
  if p_tenant_id is null then
    return false;
  end if;
  v_state := billing_private.tenant_billing_access_v1(p_tenant_id);
  return coalesce((v_state ->> 'enforced')::boolean, false)
    and v_state ->> 'state' = 'restricted';
end;
$function$;

revoke all on function billing_private.tenant_entries_blocked_v1(uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Avisos idempotentes (BIL-18)
-- ---------------------------------------------------------------------------
create table if not exists billing_private.dunning_notifications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  subscription_id uuid not null references public.subscriptions (id) on delete cascade,
  kind text not null check (
    kind = any (array['payment_failed', 'restriction_imminent', 'service_restored']::text[])
  ),
  episode_started_at timestamptz not null,
  status text not null default 'claimed' check (
    status = any (array['claimed', 'sent', 'failed']::text[])
  ),
  attempts integer not null default 1 check (attempts >= 1),
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint dunning_notifications_once unique (subscription_id, kind, episode_started_at)
);

alter table billing_private.dunning_notifications enable row level security;
revoke all on table billing_private.dunning_notifications
  from public, anon, authenticated, service_role;

comment on table billing_private.dunning_notifications is
  'Registro de avisos de impago (BIL-18). Clave única (subscription_id, kind, episode_started_at): un aviso por tipo y episodio. Se reserva antes de enviar.';

-- Reserva un aviso. Solo quien obtiene claimed = true envía. Un aviso failed
-- se puede reservar de nuevo pasados 10 minutos y hasta 5 intentos.
create or replace function public.claim_dunning_notification_v1(
  p_subscription_id uuid,
  p_kind text
)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path to ''
  as $function$
declare
  v_sub public.subscriptions%rowtype;
  v_settings billing_private.dunning_settings%rowtype;
  v_episode timestamptz;
  v_row billing_private.dunning_notifications%rowtype;
  v_recipients text[];
begin
  if p_kind is null
     or p_kind <> all (array['payment_failed', 'restriction_imminent', 'service_restored']::text[])
  then
    return pg_catalog.jsonb_build_object('claimed', false, 'reason', 'invalid_kind');
  end if;

  select * into v_settings from billing_private.dunning_settings where id;
  if not found or not v_settings.enforcement_enabled then
    return pg_catalog.jsonb_build_object('claimed', false, 'reason', 'enforcement_off');
  end if;

  select * into v_sub from public.subscriptions s where s.id = p_subscription_id;
  if not found then
    return pg_catalog.jsonb_build_object('claimed', false, 'reason', 'subscription_not_found');
  end if;

  if p_kind in ('payment_failed', 'restriction_imminent') then
    if v_sub.status <> all (array['past_due', 'unpaid']::text[]) or v_sub.past_due_since is null then
      return pg_catalog.jsonb_build_object('claimed', false, 'reason', 'not_in_episode');
    end if;
    v_episode := v_sub.past_due_since;
  else
    -- service_restored: solo tras un aviso de impago enviado en un episodio
    -- ya cerrado y sin aviso de recuperación.
    if v_sub.status <> all (array['active', 'trialing']::text[]) then
      return pg_catalog.jsonb_build_object('claimed', false, 'reason', 'not_restored');
    end if;
    select n.episode_started_at into v_episode
    from billing_private.dunning_notifications n
    where n.subscription_id = p_subscription_id
      and n.kind = 'payment_failed'
      and n.status = 'sent'
      and not exists (
        select 1 from billing_private.dunning_notifications r
        where r.subscription_id = n.subscription_id
          and r.kind = 'service_restored'
          and r.episode_started_at = n.episode_started_at
          and r.status <> 'failed'
      )
    order by n.episode_started_at desc
    limit 1;
    if v_episode is null then
      return pg_catalog.jsonb_build_object('claimed', false, 'reason', 'no_open_notice');
    end if;
  end if;

  insert into billing_private.dunning_notifications (
    tenant_id, subscription_id, kind, episode_started_at
  ) values (
    v_sub.tenant_id, v_sub.id, p_kind, v_episode
  )
  on conflict on constraint dunning_notifications_once do nothing
  returning * into v_row;

  if v_row.id is null then
    update billing_private.dunning_notifications n
    set status = 'claimed',
        attempts = n.attempts + 1,
        updated_at = pg_catalog.now()
    where n.subscription_id = v_sub.id
      and n.kind = p_kind
      and n.episode_started_at = v_episode
      and n.status = 'failed'
      and n.attempts < 5
      and n.updated_at < pg_catalog.now() - interval '10 minutes'
    returning * into v_row;
  end if;

  if v_row.id is null then
    return pg_catalog.jsonb_build_object('claimed', false, 'reason', 'already_claimed');
  end if;

  select coalesce(pg_catalog.array_agg(u.email::text order by u.email), '{}'::text[])
  into v_recipients
  from public.memberships m
  join auth.users u on u.id = m.user_id
  where m.tenant_id = v_sub.tenant_id
    and m.role = 'owner'
    and m.active is true
    and u.email is not null;

  return pg_catalog.jsonb_build_object(
    'claimed', true,
    'notification_id', v_row.id,
    'tenant_id', v_sub.tenant_id,
    'subscription_id', v_sub.id,
    'kind', p_kind,
    'episode_started_at', v_episode,
    'grace_ends_at', v_episode + pg_catalog.make_interval(days => v_settings.grace_days),
    'recipients', pg_catalog.to_jsonb(v_recipients)
  );
end;
$function$;

comment on function public.claim_dunning_notification_v1(uuid, text) is
  'Service-only. Reserva idempotente de un aviso de impago (BIL-18). claimed = false si la bandera está desactivada, si no procede o si ya se reservó.';

revoke all on function public.claim_dunning_notification_v1(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_dunning_notification_v1(uuid, text) to service_role;

create or replace function public.finish_dunning_notification_v1(
  p_notification_id uuid,
  p_sent boolean,
  p_provider_message_id text default null,
  p_error text default null
)
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path to ''
  as $function$
begin
  update billing_private.dunning_notifications n
  set status = case when p_sent then 'sent' else 'failed' end,
      provider_message_id = case when p_sent then p_provider_message_id else n.provider_message_id end,
      last_error = case when p_sent then null else pg_catalog.left(coalesce(p_error, 'unknown'), 500) end,
      updated_at = pg_catalog.now()
  where n.id = p_notification_id
    and n.status = 'claimed';
  return found;
end;
$function$;

revoke all on function public.finish_dunning_notification_v1(uuid, boolean, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.finish_dunning_notification_v1(uuid, boolean, text, text) to service_role;

-- Suscripciones cuyo aviso previo a la restricción toca ahora (trabajo diario).
create or replace function public.list_due_restriction_notices_v1(p_limit integer default 200)
  returns table (subscription_id uuid, tenant_id uuid, episode_started_at timestamptz, grace_ends_at timestamptz)
  language sql
  stable
  security definer
  set search_path to ''
  as $function$
  with cfg as (
    select d.grace_days, d.pre_restriction_notice_hours, d.enforcement_enabled
    from billing_private.dunning_settings d
    where d.id
  )
  select s.id, s.tenant_id, s.past_due_since,
         s.past_due_since + pg_catalog.make_interval(days => cfg.grace_days)
  from public.subscriptions s
  cross join cfg
  where cfg.enforcement_enabled
    and s.provider = 'stripe'
    and s.status = 'past_due'
    and s.past_due_since is not null
    and pg_catalog.now() >= s.past_due_since
      + pg_catalog.make_interval(days => cfg.grace_days)
      - pg_catalog.make_interval(hours => cfg.pre_restriction_notice_hours)
    and pg_catalog.now() < s.past_due_since + pg_catalog.make_interval(days => cfg.grace_days)
    and not exists (
      select 1 from billing_private.dunning_notifications n
      where n.subscription_id = s.id
        and n.kind = 'restriction_imminent'
        and n.episode_started_at = s.past_due_since
        and n.status <> 'failed'
    )
  order by s.past_due_since
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
$function$;

revoke all on function public.list_due_restriction_notices_v1(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.list_due_restriction_notices_v1(integer) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Kiosk durante la restricción (BIL-19)
-- Mismo envoltorio que 20260930140000_kiosk_payload_v2; solo antepone la
-- puerta. Con la bandera desactivada la puerta devuelve false siempre.
-- ---------------------------------------------------------------------------
create or replace function public.submit_kiosk_order(
  p_tenant_slug text,
  p_client_key text,
  p_issued_at bigint,
  p_purpose text,
  p_binding text,
  p_signature text,
  p_permit_id uuid,
  p_submission_id uuid,
  p_title text,
  p_service_id uuid,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_description text,
  p_description_plain text,
  p_due_at timestamptz,
  p_observations text
)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path to ''
  as $function$
declare
  v_tenant_id uuid;
begin
  select t.id into v_tenant_id from public.tenants t where t.slug = p_tenant_slug;
  if billing_private.tenant_entries_blocked_v1(v_tenant_id) then
    return pg_catalog.jsonb_build_object('status', 'unavailable');
  end if;

  return kiosk_private.submit_kiosk_order(
    p_tenant_slug, p_client_key, p_issued_at, p_purpose, p_binding, p_signature,
    p_permit_id, p_submission_id, p_title, p_service_id, p_contact_name,
    p_contact_email, p_contact_phone, p_description, p_description_plain,
    p_due_at, p_observations
  );
end;
$function$;
