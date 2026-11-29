-- Rollback for 20261129220000_invitation_token_server_only_v1.sql.
--
-- NO HAY ROLLBACK POR DISEÑO (SEC-2, resolución SDD-003).
-- Volver a devolver el token desde create/resend_tenant_invitation a
-- `authenticated` reabre la exposición del token de invitación.
--
-- Recuperación segura si la app nueva falla tras aplicar la migración:
--   - Redesplegar una versión de la app que incluya lib/invitations/delivery.ts
--     (emite el token con issue_tenant_invitation_delivery).
--   - Una versión anterior a SEC-2 sigue siendo segura (resolve es un stub NULL
--     y la RPC ya no devuelve token), pero sus invitaciones fallan con 500 sin
--     enviar email hasta redesplegar.
do $$
begin
  raise exception 'SEC-2 token migration has no rollback by design: returning the token to clients reopens SEC-2';
end
$$;
