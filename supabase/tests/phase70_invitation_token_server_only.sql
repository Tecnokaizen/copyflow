-- SEC-2 · El token de invitación solo lo obtiene el servidor.
-- Run after 20261129220000_invitation_token_server_only_v1.sql.
-- Convención: termina sin error si pasa (exit 0); cualquier fallo lanza excepción.
-- Todas las escrituras se revierten.

begin;

do $phase70$
declare
  v_owner uuid := 'a7000000-0000-4000-8000-000000000001';
  v_staff uuid := 'a7000000-0000-4000-8000-000000000002';
  v_other_owner uuid := 'a7000000-0000-4000-8000-000000000003';
  v_existing uuid := 'a7000000-0000-4000-8000-000000000004';
  v_admin uuid := 'a7000000-0000-4000-8000-000000000005';
  v_tenant uuid := 'a7000000-0000-4000-8000-000000000011';
  v_tenant_other uuid := 'a7000000-0000-4000-8000-000000000012';
  v_inv jsonb;
  v_inv_admin jsonb;
  v_issued jsonb;
  v_issued2 jsonb;
  v_resent jsonb;
  v_preview jsonb;
  v_state text;
  r record;
begin
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token,
    email_change_token_new, email_change
  ) values
    (v_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@phase70.test', crypt('pw', gen_salt('bf')), now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    (v_staff, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@phase70.test', crypt('pw', gen_salt('bf')), now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    (v_other_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'otro@phase70.test', crypt('pw', gen_salt('bf')), now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    (v_existing, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'existente@phase70.test', crypt('pw', gen_salt('bf')), null, '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    (v_admin, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@phase70.test', crypt('pw', gen_salt('bf')), now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
  insert into public.profiles (id) values (v_owner), (v_staff), (v_other_owner), (v_existing), (v_admin);
  insert into public.tenants (id, name, slug, active) values
    (v_tenant, 'Tenant Phase70', 'tenant-phase70', true),
    (v_tenant_other, 'Otro Phase70', 'otro-phase70', true);
  insert into public.memberships (tenant_id, user_id, role, active) values
    (v_tenant, v_owner, 'owner', true),
    (v_tenant, v_staff, 'staff', true),
    (v_tenant, v_admin, 'admin', true),
    (v_tenant_other, v_other_owner, 'owner', true);

  -- 1. create/resend como `authenticated` ya no devuelven el token.
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  execute 'set local role authenticated';
  v_inv := public.create_tenant_invitation(v_tenant, 'nuevo@phase70.test', 'staff');
  v_inv_admin := public.create_tenant_invitation(v_tenant, 'gestor@phase70.test', 'admin');
  execute 'reset role';
  if v_inv ? 'token' or v_inv_admin ? 'token' then
    raise exception 'FAIL create_tenant_invitation devuelve token a authenticated';
  end if;
  update public.tenant_invitations set last_sent_at = now() - interval '2 minutes'
  where id = (v_inv ->> 'invitation_id')::uuid;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  execute 'set local role authenticated';
  v_resent := public.resend_tenant_invitation((v_inv ->> 'invitation_id')::uuid);
  execute 'reset role';
  if v_resent ? 'token' then
    raise exception 'FAIL resend_tenant_invitation devuelve token a authenticated';
  end if;

  -- 2. Ninguna función ejecutable por anon/authenticated devuelve una clave token.
  if has_function_privilege('anon', 'public.issue_tenant_invitation_delivery(uuid,uuid,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.issue_tenant_invitation_delivery(uuid,uuid,uuid)', 'EXECUTE')
     or has_function_privilege('public', 'public.issue_tenant_invitation_delivery(uuid,uuid,uuid)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.issue_tenant_invitation_delivery(uuid,uuid,uuid)', 'EXECUTE') then
    raise exception 'FAIL permisos de issue_tenant_invitation_delivery';
  end if;
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and pg_get_functiondef(p.oid) ~* '''token''\s*,\s*v_token'
      and (has_function_privilege('authenticated', p.oid, 'EXECUTE') or has_function_privilege('anon', p.oid, 'EXECUTE'))
  loop
    raise exception 'FAIL % devuelve token y es ejecutable por clientes', r.fn;
  end loop;

  -- 3. Emisión válida: token de 64 hex, hash guardado y token anterior inválido.
  v_issued := public.issue_tenant_invitation_delivery((v_inv ->> 'invitation_id')::uuid, v_tenant, v_owner);
  if (v_issued ->> 'token') !~ '^[0-9a-f]{64}$'
     or (v_issued ->> 'invitation_id') is distinct from (v_inv ->> 'invitation_id')
     or (v_issued ->> 'email') is distinct from 'nuevo@phase70.test'
     or not exists (
       select 1 from public.tenant_invitations
       where id = (v_inv ->> 'invitation_id')::uuid
         and token_hash = public.hash_invitation_token(v_issued ->> 'token')
     ) then
    raise exception 'FAIL emisión válida: %', v_issued - 'token';
  end if;
  v_issued2 := public.issue_tenant_invitation_delivery((v_inv ->> 'invitation_id')::uuid, v_tenant, v_owner);
  if (public.preview_tenant_invitation(v_issued ->> 'token') ->> 'status') is distinct from 'not_found'
     or (public.preview_tenant_invitation(v_issued2 ->> 'token') ->> 'status') is distinct from 'pending' then
    raise exception 'FAIL la rotación no invalida el token anterior';
  end if;

  -- 4. Vinculación actor/tenant/rol: todo lo que no corresponde se rechaza.
  for r in
    select * from (values
      ('tenant equivocado', (v_inv ->> 'invitation_id')::uuid, v_tenant_other, v_owner, '42501|P0002'),
      ('actor de otro tenant', (v_inv ->> 'invitation_id')::uuid, v_tenant, v_other_owner, '42501'),
      ('actor sin permisos (staff)', (v_inv ->> 'invitation_id')::uuid, v_tenant, v_staff, '42501'),
      ('admin sobre invitación admin', (v_inv_admin ->> 'invitation_id')::uuid, v_tenant, v_admin, '42501'),
      ('actor inexistente', (v_inv ->> 'invitation_id')::uuid, v_tenant, gen_random_uuid(), '42501'),
      ('invitación inexistente', gen_random_uuid(), v_tenant, v_owner, 'P0002'),
      ('argumentos nulos', null::uuid, v_tenant, v_owner, '22023')
    ) as t(caso, inv, tenant, actor, expected)
  loop
    v_state := null;
    begin
      perform public.issue_tenant_invitation_delivery(r.inv, r.tenant, r.actor);
    exception when others then
      v_state := sqlstate;
    end;
    if v_state is null or v_state !~ ('^(' || r.expected || ')$') then
      raise exception 'FAIL vinculación (%): sqlstate=%', r.caso, v_state;
    end if;
  end loop;

  -- 5. Estado: caducada, sustituida, aceptada y tenant inactivo no emiten token.
  update public.tenant_invitations set expires_at = now() - interval '1 minute'
  where id = (v_inv ->> 'invitation_id')::uuid;
  v_state := null;
  begin
    perform public.issue_tenant_invitation_delivery((v_inv ->> 'invitation_id')::uuid, v_tenant, v_owner);
  exception when others then v_state := sqlstate;
  end;
  if v_state is distinct from '22023' then
    raise exception 'FAIL invitación caducada emitió token (%)', v_state;
  end if;

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  execute 'set local role authenticated';
  v_inv := public.create_tenant_invitation(v_tenant, 'nuevo@phase70.test', 'staff'); -- sustituye la caducada
  v_resent := public.create_tenant_invitation(v_tenant, 'nuevo@phase70.test', 'staff'); -- sustituye a la anterior
  execute 'reset role';
  v_state := null;
  begin
    perform public.issue_tenant_invitation_delivery((v_inv ->> 'invitation_id')::uuid, v_tenant, v_owner);
  exception when others then v_state := sqlstate;
  end;
  if v_state is distinct from '22023' then
    raise exception 'FAIL invitación sustituida emitió token (%)', v_state;
  end if;

  -- Contexto de servicio: sin sub JWT (el trigger de inmutabilidad lo exige).
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  update public.tenants set active = false where id = v_tenant;
  v_state := null;
  begin
    perform public.issue_tenant_invitation_delivery((v_resent ->> 'invitation_id')::uuid, v_tenant, v_owner);
  exception when others then v_state := sqlstate;
  end;
  if v_state is distinct from 'P0002' then
    raise exception 'FAIL tenant inactivo emitió token (%)', v_state;
  end if;
  update public.tenants set active = true where id = v_tenant;

  -- 6. Cuenta existente (incluso sin confirmar ni organización): requires_login.
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  execute 'set local role authenticated';
  v_inv := public.create_tenant_invitation(v_tenant, 'existente@phase70.test', 'staff');
  execute 'reset role';
  v_issued := public.issue_tenant_invitation_delivery((v_inv ->> 'invitation_id')::uuid, v_tenant, v_owner);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  v_preview := public.preview_tenant_invitation(v_issued ->> 'token');
  execute 'reset role';
  if (v_preview ->> 'requires_login') is distinct from 'true' or v_preview ? 'token' or v_preview ? 'auth_user_id' then
    raise exception 'FAIL preview de cuenta existente: %', v_preview;
  end if;

  -- 7. Una invitación aceptada no se puede reutilizar ni volver a emitir.
  perform set_config('request.jwt.claim.sub', v_existing::text, true);
  execute 'set local role authenticated';
  perform public.accept_tenant_invitation(v_issued ->> 'token');
  v_state := null;
  begin
    perform public.accept_tenant_invitation(v_issued ->> 'token');
  exception when others then v_state := sqlstate;
  end;
  execute 'reset role';
  if v_state is null then
    raise exception 'FAIL invitación aceptada reutilizable';
  end if;
  v_state := null;
  begin
    perform public.issue_tenant_invitation_delivery((v_inv ->> 'invitation_id')::uuid, v_tenant, v_owner);
  exception when others then v_state := sqlstate;
  end;
  if v_state is distinct from '22023' then
    raise exception 'FAIL invitación aceptada emitió token (%)', v_state;
  end if;

  -- 8. C-1 sigue vigente: resolve nunca devuelve una cuenta.
  if public.resolve_invitation_auth_user(v_issued2 ->> 'token') is not null then
    raise exception 'FAIL resolve_invitation_auth_user volvió a resolver cuentas';
  end if;

  raise notice 'phase70 invitation token server-only: all assertions passed';
end
$phase70$;

rollback;
