-- SEC-2 · Contención C-1 (parcial). Resolución arquitectónica SDD-003.
--
-- Problema: POST /api/invitations/signup llamaba a resolve_invitation_auth_user
-- para encontrar una cuenta de Auth existente sin membership («huérfana») y,
-- con el token de la invitación, le reescribía la contraseña y confirmaba su
-- email (admin.auth.admin.updateUserById). Como create_tenant_invitation y
-- resend_tenant_invitation devuelven el token a `authenticated`, un owner/admin
-- de cualquier tenant podía tomar cuentas ajenas sin organización.
--
-- Contención: la función devuelve siempre NULL. Con el código actual, sin
-- redesplegar, el signup intenta crear la cuenta, Auth la rechaza porque el
-- email ya existe y la ruta responde 409 ACCOUNT_EXISTS («Inicia sesión»).
-- El alta de emails nuevos y la aceptación con sesión iniciada
-- (POST /api/invitations/accept) no cambian.
--
-- Alcance: NO cierra SEC-2. Sigue habiendo exposición del token a
-- `authenticated` y alta de cuentas confirmadas para emails que aún no existen.
-- Ambas se cierran en la corrección completa (fix/security-invitation-credentials).
--
-- Sin rollback por diseño: restaurar la función anterior reactivaría la toma
-- de cuentas. La recuperación es siempre hacia delante.

create or replace function public.resolve_invitation_auth_user(p_token text)
  returns uuid
  language sql
  stable
  security invoker
  set search_path to ''
as $function$
  -- SEC-2 C-1: nunca resolver cuentas existentes para reescribir credenciales.
  select null::uuid;
$function$;

comment on function public.resolve_invitation_auth_user(text) is
  'SEC-2 C-1 (contención parcial): siempre NULL. Una invitación nunca resuelve ni modifica credenciales de cuentas existentes. Se elimina en la corrección completa de SEC-2. No restaurar la versión anterior.';

revoke all on function public.resolve_invitation_auth_user(text) from public;
revoke all on function public.resolve_invitation_auth_user(text) from anon;
revoke all on function public.resolve_invitation_auth_user(text) from authenticated;
grant execute on function public.resolve_invitation_auth_user(text) to service_role;
