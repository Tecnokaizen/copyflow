## 1. Verificación previa (solo lectura)

- [ ] 1.1 Repetir en Staging la consulta de privilegios de `anon` y `authenticated` y de `pg_default_acl`, y registrar el resultado
- [ ] 1.2 Confirmar con `pg_depend` y el código que ninguna función ni ruta usa REFERENCES, TRIGGER o MAINTAIN de `anon`

## 2. Migración (requiere autorización independiente para Production)

- [ ] 2.1 Crear `supabase/migrations/2026120xxxxxxx_revoke_anon_structural_privileges_v1.sql`: `REVOKE REFERENCES, TRIGGER, MAINTAIN ON ALL TABLES IN SCHEMA public FROM anon` y `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE REFERENCES, TRIGGER, MAINTAIN ON TABLES FROM anon`
- [ ] 2.2 Crear el script de rollback en `supabase/rollbacks/`

## 3. Pruebas

- [ ] 3.1 Ampliar `supabase/tests/release_gate_security_invariants.sql` a los ocho privilegios de `anon` y a `pg_default_acl` (SCY-02, SCY-08)
- [ ] 3.2 Escenario de tabla nueva: crear una tabla como `postgres` en una transacción y comprobar que `anon` no tiene privilegios (SCY-08)

## 4. Promoción

- [ ] 4.1 Aplicar en Staging y ejecutar el release gate completo
- [ ] 4.2 Backup B1.3 de menos de 2 h, autorización de Ruben, migración en Production y consulta de verificación
