## 1. Migración (requiere autorización independiente para Production)

- [ ] 1.1 Crear `supabase/migrations/20261202xxxxxx_tenant_slug_immutability_v1.sql`: función de trigger con `search_path` vacío, trigger `BEFORE UPDATE OF slug`, `REVOKE` de `EXECUTE` a roles de cliente
- [ ] 1.2 Crear `supabase/rollbacks/20261202xxxxxx_tenant_slug_immutability_v1.rollback.sql` (`DROP TRIGGER` y `DROP FUNCTION`)

## 2. Pruebas (una por escenario)

- [ ] 2.1 `supabase/tests/phase72_tenant_slug_immutability.sql`: owner/admin autenticado cambia el slug → 42501 y slug intacto (TEN-08, escenario 1)
- [ ] 2.2 Misma suite: actualizar otra columna o repetir el slug → éxito (TEN-08, escenario 2)
- [ ] 2.3 Añadir la suite al job Database de `.github/workflows/release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`
- [ ] 2.4 Comprobar que `release_gate_security_invariants.sql` sigue en verde con la función nueva

## 3. Verificación y cierre

- [ ] 3.1 Búsqueda de escrituras a `tenants.slug` en `app/` y `lib/` sin resultados
- [ ] 3.2 Actualizar `docs/sdd-baseline/evidence/platform-tenancy.md` (fila TEN-08, disponibilidad por entorno) y marcar OQ-09 como resuelta
- [ ] 3.3 Archivar el change en la misma PR que el código y revisar el `Purpose`
- [ ] 3.4 Staging: aplicar la migración y registrar verificación; Production solo con autorización expresa y backup B1.3
