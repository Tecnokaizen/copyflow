-- Rollback for 20261204110000_tenant_entitlements_read_v1.sql
-- (consolidate-tenant-entitlements, migración A1).
-- Solo retira la función de lectura: no hay datos ni derechos que deshacer.
-- Antes de ejecutar: confirmar que ninguna versión desplegada consume la
-- lectura única sin el respaldo de tenant_has_feature (lib/entitlements).
begin;
drop function if exists public.resolve_tenant_entitlements_v1(uuid);
commit;
