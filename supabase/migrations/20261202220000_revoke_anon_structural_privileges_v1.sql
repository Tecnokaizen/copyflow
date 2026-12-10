-- OQ-30 · anon no necesita privilegios estructurales sobre las tablas de public.
-- Change: revoke-anon-structural-table-privileges. Resolución arquitectónica SDD-036.
--
-- Observado en Production (solo lectura, 02/12/2026): anon conserva REFERENCES,
-- TRIGGER y MAINTAIN (privilegio `m`, PostgreSQL 17) sobre 2 tablas, heredados de
-- los privilegios por defecto de `postgres` en public. anon no tiene DML ni
-- CREATE en public: no era explotable por la API; se revoca por higiene y para
-- que las tablas futuras no lo hereden.
--
-- No toca `authenticated` (xtm en 23 tablas): decisión aparte.
-- Idempotente: REVOKE sobre un privilegio no concedido no falla.

revoke references, trigger, maintain on all tables in schema public from anon;

alter default privileges for role postgres in schema public
  revoke references, trigger, maintain on tables from anon;
