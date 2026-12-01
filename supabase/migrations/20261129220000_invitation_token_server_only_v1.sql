-- SEC-2 · Corrección completa: el token de invitación solo lo obtiene el servidor.
-- Resolución arquitectónica SDD-003, D-4. Base: contención C-1 (20261129210000).
--
-- 1. issue_tenant_invitation_delivery (solo service_role): revalida invitación,
--    tenant, actor y rol, rota token_hash bajo bloqueo y devuelve el token
--    únicamente al servidor que envía el email.
-- 2. create_tenant_invitation y resend_tenant_invitation dejan de devolver el
--    token (siguen generando y guardando un hash, que queda inservible porque
--    nadie conoce su valor; issue lo rota antes de enviar).
-- 3. preview_tenant_invitation: requires_login = existe una cuenta con ese email,
--    en cualquier estado. Ninguna invitación modifica credenciales existentes
--    (D-SEC-1, opción estricta).
--
-- Orden de despliegue (ventana mínima): primero la app compatible con ambos
-- esquemas (usa issue si existe; si no, el token de la RPC, solo en servidor),
-- después esta migración. Al aplicarla termina la exposición del token.
-- Sin rollback por diseño: devolver el token a `authenticated` reabre SEC-2.
-- resolve_invitation_auth_user se mantiene como stub NULL (C-1) para que
-- cualquier versión antigua de la app siga siendo segura.

set local lock_timeout = '5s';


create or replace function public.issue_tenant_invitation_delivery(
  p_invitation_id uuid,
  p_tenant_id uuid,
  p_actor_user_id uuid
)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
as $function$
declare
  v_invitation public.tenant_invitations%rowtype;
  v_tenant public.tenants%rowtype;
  v_actor_role text;
  v_token text;
begin
  if p_invitation_id is null or p_tenant_id is null or p_actor_user_id is null then
    raise exception 'invalid value' using errcode = '22023';
  end if;

  -- Serializa emisiones y reenvíos concurrentes de la misma invitación.
  select i.*
  into v_invitation
  from public.tenant_invitations i
  where i.id = p_invitation_id
    and i.tenant_id = p_tenant_id
  for update;

  if v_invitation.id is null then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;

  if v_invitation.status <> 'pending' then
    raise exception 'invitation not pending' using errcode = '22023';
  end if;

  if v_invitation.expires_at <= now() then
    raise exception 'invitation expired' using errcode = '22023';
  end if;

  select t.*
  into v_tenant
  from public.tenants t
  where t.id = v_invitation.tenant_id
    and t.active = true;

  if v_tenant.id is null then
    raise exception 'tenant not found' using errcode = 'P0002';
  end if;

  select m.role
  into v_actor_role
  from public.memberships m
  where m.tenant_id = v_invitation.tenant_id
    and m.user_id = p_actor_user_id
    and m.active = true;

  if v_actor_role is null
     or not public.actor_can_assign_membership_role(v_actor_role, v_invitation.role)
     or not public.actor_can_manage_membership_target(v_actor_role, v_invitation.role) then
    raise exception 'tenant access denied' using errcode = '42501';
  end if;

  v_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');

  update public.tenant_invitations
  set
    token_hash = public.hash_invitation_token(v_token),
    updated_at = now()
  where id = v_invitation.id
  returning * into v_invitation;

  return pg_catalog.jsonb_build_object(
    'invitation_id', v_invitation.id,
    'tenant_id', v_tenant.id,
    'tenant_name', v_tenant.name,
    'tenant_slug', v_tenant.slug,
    'email', v_invitation.email_normalized,
    'role', v_invitation.role,
    'name', v_invitation.name,
    'add_to_personal', v_invitation.add_to_personal,
    'expires_at', v_invitation.expires_at,
    'send_attempts', v_invitation.send_attempts,
    'token', v_token
  );
end;
$function$;

comment on function public.issue_tenant_invitation_delivery(uuid, uuid, uuid) is
  'SEC-2: emite el token de una invitación pending para enviarlo por email. Solo service_role. Revalida tenant activo, invitación vigente y que el actor (membership activa) pueda asignar y gestionar el rol. Rota token_hash bajo FOR UPDATE.';

revoke all on function public.issue_tenant_invitation_delivery(uuid, uuid, uuid) from public;
revoke all on function public.issue_tenant_invitation_delivery(uuid, uuid, uuid) from anon;
revoke all on function public.issue_tenant_invitation_delivery(uuid, uuid, uuid) from authenticated;
grant execute on function public.issue_tenant_invitation_delivery(uuid, uuid, uuid) to service_role;

create or replace function public.create_tenant_invitation(
  p_tenant_id uuid,
  p_email text,
  p_role text,
  p_name text DEFAULT NULL,
  p_add_to_personal boolean DEFAULT false
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_email text;
  v_role text;
  v_name text;
  v_token text;
  v_token_hash bytea;
  v_expires_at timestamptz;
  v_invitation public.tenant_invitations%rowtype;
  v_existing public.tenant_invitations%rowtype;
  v_tenant public.tenants%rowtype;
begin
  if v_actor_id is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if p_tenant_id is null then
    raise exception 'invalid value' using errcode = '22023';
  end if;

  v_role := nullif(btrim(coalesce(p_role, '')), '');
  if v_role is null or not public.is_invitable_membership_role(v_role) then
    raise exception 'invalid role' using errcode = '22023';
  end if;

  v_email := public.normalize_invitation_email(p_email);
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;

  v_name := nullif(btrim(coalesce(p_name, '')), '');
  if v_name is not null and char_length(v_name) > 120 then
    raise exception 'invalid value' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_tenant_id::text || ':' || v_email, 0)
  );

  select m.role
  into v_actor_role
  from public.memberships m
  where m.tenant_id = p_tenant_id
    and m.user_id = v_actor_id
    and m.active = true
  for update;

  if v_actor_role is null then
    raise exception 'tenant access denied' using errcode = '42501';
  end if;

  if not public.actor_can_assign_membership_role(v_actor_role, v_role) then
    raise exception 'tenant access denied' using errcode = '42501';
  end if;

  select t.*
  into v_tenant
  from public.tenants t
  where t.id = p_tenant_id
    and t.active = true;

  if v_tenant.id is null then
    raise exception 'tenant not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from auth.users u
    join public.memberships m
      on m.user_id = u.id
    where m.tenant_id = p_tenant_id
      and m.active = true
      and public.normalize_invitation_email(u.email) = v_email
  ) then
    raise exception 'already a member' using errcode = '23505';
  end if;

  select i.*
  into v_existing
  from public.tenant_invitations i
  where i.tenant_id = p_tenant_id
    and i.email_normalized = v_email
    and i.status = 'pending'
  for update;

  if v_existing.id is not null then
    if not public.actor_can_manage_membership_target(v_actor_role, v_existing.role) then
      raise exception 'tenant access denied' using errcode = '42501';
    end if;

    update public.tenant_invitations
    set
      status = 'superseded',
      updated_at = now()
    where id = v_existing.id;
  end if;

  v_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := public.hash_invitation_token(v_token);
  v_expires_at := now() + interval '7 days';

  insert into public.tenant_invitations (
    tenant_id,
    email,
    email_normalized,
    role,
    name,
    add_to_personal,
    token_hash,
    status,
    invited_by_user_id,
    expires_at,
    last_sent_at,
    send_attempts
  )
  values (
    p_tenant_id,
    v_email,
    v_email,
    v_role,
    v_name,
    coalesce(p_add_to_personal, false),
    v_token_hash,
    'pending',
    v_actor_id,
    v_expires_at,
    now(),
    1
  )
  returning * into v_invitation;

  return pg_catalog.jsonb_build_object(
    'invitation_id', v_invitation.id,
    'tenant_id', v_tenant.id,
    'tenant_name', v_tenant.name,
    'tenant_slug', v_tenant.slug,
    'email', v_invitation.email_normalized,
    'role', v_invitation.role,
    'name', v_invitation.name,
    'add_to_personal', v_invitation.add_to_personal,
    'expires_at', v_invitation.expires_at,
    'send_attempts', v_invitation.send_attempts
  );
end;
$function$;


create or replace function public.resend_tenant_invitation(
  p_invitation_id uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_invitation public.tenant_invitations%rowtype;
  v_token text;
  v_token_hash bytea;
  v_tenant public.tenants%rowtype;
begin
  if v_actor_id is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if p_invitation_id is null then
    raise exception 'invalid value' using errcode = '22023';
  end if;

  select i.*
  into v_invitation
  from public.tenant_invitations i
  where i.id = p_invitation_id
  for update;

  if v_invitation.id is null then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;

  select m.role
  into v_actor_role
  from public.memberships m
  where m.tenant_id = v_invitation.tenant_id
    and m.user_id = v_actor_id
    and m.active = true
  for update;

  if v_actor_role is null then
    raise exception 'tenant access denied' using errcode = '42501';
  end if;

  if v_invitation.status <> 'pending' then
    raise exception 'invitation not pending' using errcode = '22023';
  end if;

  if not public.actor_can_manage_membership_target(v_actor_role, v_invitation.role) then
    raise exception 'tenant access denied' using errcode = '42501';
  end if;

  -- Rate limits BEFORE rotating the token.
  if v_invitation.send_attempts >= 10 then
    raise exception 'invitation resend limit reached' using errcode = 'GTC02';
  end if;

  if v_invitation.last_sent_at is not null
     and v_invitation.last_sent_at > (now() - interval '60 seconds') then
    raise exception 'invitation resend too soon' using errcode = 'GTC01';
  end if;

  select t.*
  into v_tenant
  from public.tenants t
  where t.id = v_invitation.tenant_id;

  v_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := public.hash_invitation_token(v_token);

  update public.tenant_invitations
  set
    token_hash = v_token_hash,
    expires_at = now() + interval '7 days',
    last_sent_at = now(),
    send_attempts = send_attempts + 1,
    updated_at = now()
  where id = v_invitation.id
  returning * into v_invitation;

  return jsonb_build_object(
    'invitation_id', v_invitation.id,
    'tenant_id', v_tenant.id,
    'tenant_name', v_tenant.name,
    'tenant_slug', v_tenant.slug,
    'email', v_invitation.email_normalized,
    'role', v_invitation.role,
    'expires_at', v_invitation.expires_at,
    'send_attempts', v_invitation.send_attempts
  );
end;
$function$;


create or replace function public.preview_tenant_invitation(p_token text)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_token text;
  v_token_hash bytea;
  v_invitation public.tenant_invitations%rowtype;
  v_tenant public.tenants%rowtype;
  v_status text;
  v_account_id uuid;
  v_email_confirmed boolean := false;
  v_has_membership boolean := false;
begin
  v_token := nullif(btrim(coalesce(p_token, '')), '');
  if v_token is null or length(v_token) <> 64 then
    return jsonb_build_object('status', 'not_found');
  end if;

  v_token_hash := public.hash_invitation_token(v_token);

  select i.*
  into v_invitation
  from public.tenant_invitations i
  where i.token_hash = v_token_hash;

  if v_invitation.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  v_status := v_invitation.status;
  if v_status = 'pending' and v_invitation.expires_at <= now() then
    v_status := 'expired';
  end if;

  if v_status <> 'pending' then
    return jsonb_build_object('status', v_status);
  end if;

  select t.*
  into v_tenant
  from public.tenants t
  where t.id = v_invitation.tenant_id
    and t.active = true;

  if v_tenant.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  select
    u.id,
    u.email_confirmed_at is not null
  into v_account_id, v_email_confirmed
  from auth.users u
  where public.normalize_invitation_email(u.email) = v_invitation.email_normalized
  limit 1;

  if v_account_id is not null then
    v_has_membership := exists (
      select 1
      from public.memberships m
      where m.user_id = v_account_id
    );
  end if;

  return jsonb_build_object(
    'status', 'pending',
    'email', v_invitation.email_normalized,
    'name', v_invitation.name,
    'role', v_invitation.role,
    'add_to_personal', v_invitation.add_to_personal,
    'tenant', jsonb_build_object(
      'id', v_tenant.id,
      'name', v_tenant.name,
      'slug', v_tenant.slug
    ),
    'requires_login', v_account_id is not null
  );
end;
$function$;


comment on function public.create_tenant_invitation(uuid, text, text, text, boolean) is
  'SEC-2: crea o sustituye la invitación pending. No devuelve el token: el servidor lo emite con issue_tenant_invitation_delivery.';
comment on function public.resend_tenant_invitation(uuid) is
  'SEC-2: aplica límites de reenvío, amplía la caducidad y rota el hash. No devuelve el token: el servidor lo emite con issue_tenant_invitation_delivery.';
comment on function public.preview_tenant_invitation(text) is
  'DEFINER acotado: preview por token (anon+authenticated). SEC-2: requires_login si existe cualquier cuenta con ese email. No expone token_hash ni auth_user_id.';

notify pgrst, 'reload schema';
