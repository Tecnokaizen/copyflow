-- Rollback for 20261129210000_invitation_orphan_recovery_containment_v1.sql.
--
-- NO HAY ROLLBACK POR DISEÑO (SEC-2, resolución SDD-003).
-- Restaurar la versión anterior de public.resolve_invitation_auth_user
-- reactivaría la toma de cuentas existentes mediante invitaciones.
-- La recuperación es siempre hacia delante: corrección completa de SEC-2
-- (fix/security-invitation-credentials). Este script falla a propósito.
do $$
begin
  raise exception 'C-1 has no rollback by design: restoring the previous function reactivates SEC-2';
end
$$;
