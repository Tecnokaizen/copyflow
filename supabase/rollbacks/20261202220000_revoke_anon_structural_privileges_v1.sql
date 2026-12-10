-- Rollback de 20261202220000_revoke_anon_structural_privileges_v1.sql.
-- Restaura el estado observado en Production el 02/12/2026: anon con
-- REFERENCES, TRIGGER y MAINTAIN por defecto en las tablas nuevas de public y
-- sobre las dos tablas que los conservaban. Reabre OQ-30 y la invariante 2b/2c
-- del release gate fallará hasta que se retire.
\set ON_ERROR_STOP on

alter default privileges for role postgres in schema public
  grant references, trigger, maintain on tables to anon;

grant references, trigger, maintain on table public.order_files, public.stores to anon;
