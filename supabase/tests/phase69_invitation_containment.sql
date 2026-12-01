-- SEC-2 · Contención C-1: una invitación nunca resuelve cuentas existentes.
-- Run after 20261129210000_invitation_orphan_recovery_containment_v1.sql.
-- Convención: termina sin error si pasa (exit 0) y lanza excepción si falla.
-- Todas las escrituras se revierten.

begin;

do $phase69$
declare
  v_admin uuid := 'a6900000-0000-4000-8000-000000000001';
  v_orphan_unconf uuid := 'a6900000-0000-4000-8000-000000000002';
  v_orphan_conf uuid := 'a6900000-0000-4000-8000-000000000003';
  v_member uuid := 'a6900000-0000-4000-8000-000000000004';
  v_tenant uuid := 'a6900000-0000-4000-8000-000000000011';
  v_tenant_other uuid := 'a6900000-0000-4000-8000-000000000012';
  v_inv jsonb;
  v_token text;
  v_pw_before text;
  v_sqlstate text;
  v_definer boolean;
begin
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token,
    email_change_token_new, email_change
  ) values
    (v_admin, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'admin@phase69.test', crypt('pw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    (v_orphan_unconf, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'huerfana-sin-confirmar@phase69.test', crypt('original', gen_salt('bf')), null,
     '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    (v_orphan_conf, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'huerfana-confirmada@phase69.test', crypt('original', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    (v_member, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'miembro@phase69.test', crypt('original', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');

  insert into public.profiles (id) values (v_admin), (v_orphan_unconf), (v_orphan_conf), (v_member);
  insert into public.tenants (id, name, slug, active) values
    (v_tenant, 'Tenant Phase69', 'tenant-phase69', true),
    (v_tenant_other, 'Otro Phase69', 'otro-phase69', true);
  insert into public.memberships (tenant_id, user_id, role, active) values
    (v_tenant, v_admin, 'admin', true),
    (v_tenant_other, v_member, 'staff', true);

  -- 1. Cuentas existentes (sin confirmar, confirmada, con membership en otro
  --    tenant) y email nuevo: resolve nunca devuelve un id.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  execute 'set local role authenticated';
  foreach v_token in array array[
    'huerfana-sin-confirmar@phase69.test',
    'huerfana-confirmada@phase69.test',
    'miembro@phase69.test',
    'nuevo@phase69.test'
  ] loop
    v_inv := public.create_tenant_invitation(v_tenant, v_token, 'staff');
    execute 'reset role';
    -- SEC-2: el token solo lo emite issue_tenant_invitation_delivery (servidor).
    v_inv := public.issue_tenant_invitation_delivery((v_inv ->> 'invitation_id')::uuid, v_tenant, v_admin);
    if public.resolve_invitation_auth_user(v_inv ->> 'token') is not null then
      raise exception 'FAIL C-1: resolve_invitation_auth_user devolvió un id para %', v_token;
    end if;
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    execute 'set local role authenticated';
  end loop;
  execute 'reset role';

  -- 2. Sin efectos colaterales: las contraseñas de las cuentas existentes no cambian.
  select encrypted_password into v_pw_before from auth.users where id = v_orphan_conf;
  if v_pw_before is null or not (v_pw_before = crypt('original', v_pw_before)) then
    raise exception 'FAIL C-1: credencial de la cuenta confirmada alterada';
  end if;

  -- 3. Permisos: solo service_role ejecuta la función.
  if has_function_privilege('anon', 'public.resolve_invitation_auth_user(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.resolve_invitation_auth_user(text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.resolve_invitation_auth_user(text)', 'EXECUTE') then
    raise exception 'FAIL C-1: permisos de resolve_invitation_auth_user incorrectos';
  end if;

  -- 4. Ya no es SECURITY DEFINER (no lee auth.users) y fija search_path.
  select p.prosecdef into v_definer
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'resolve_invitation_auth_user';
  if v_definer is distinct from false then
    raise exception 'FAIL C-1: resolve_invitation_auth_user no debe ser SECURITY DEFINER';
  end if;

  -- 5. La aceptación con sesión iniciada sigue funcionando para cuentas existentes.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  execute 'set local role authenticated';
  v_inv := public.create_tenant_invitation(v_tenant, 'acepta@phase69.test', 'staff');
  execute 'reset role';
  v_inv := public.issue_tenant_invitation_delivery((v_inv ->> 'invitation_id')::uuid, v_tenant, v_admin);
  update auth.users set email = 'acepta@phase69.test' where id = v_orphan_conf;
  perform set_config('request.jwt.claim.sub', v_orphan_conf::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_orphan_conf, 'email', 'acepta@phase69.test', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.accept_tenant_invitation(v_inv ->> 'token');
  exception when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate;
    execute 'reset role';
    raise exception 'FAIL C-1: accept_tenant_invitation con sesión falló (%): %', v_sqlstate, sqlerrm;
  end;
  execute 'reset role';
  if not exists (
    select 1 from public.memberships
    where tenant_id = v_tenant and user_id = v_orphan_conf and active
  ) then
    raise exception 'FAIL C-1: la aceptación con sesión no creó la membership';
  end if;

  raise notice 'phase69 invitation containment: all assertions passed';
end
$phase69$;

rollback;
