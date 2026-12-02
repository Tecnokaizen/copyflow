## 1. Migración (requiere autorización independiente para Production)

- [ ] 1.1 Crear `supabase/migrations/2026120xxxxxxx_tenant_slug_immutability_v1.sql`: tabla `tenant_slug_changes` con RLS y trigger de solo inserción, función `rename_tenant_slug_v1` (`SECURITY DEFINER`, `search_path` vacío, `EXECUTE` solo a `service_role`), función de trigger y trigger `BEFORE UPDATE OF slug` con marcador `app.tenant_slug_change`
- [ ] 1.2 Crear `supabase/rollbacks/2026120xxxxxxx_tenant_slug_immutability_v1.sql` (`DROP TRIGGER`, `DROP FUNCTION`, `DROP TABLE` si está vacía)

## 2. Pruebas (una por escenario)

- [ ] 2.1 `supabase/tests/phase77_tenant_slug_immutability.sql`: owner/admin autenticado cambia el slug → 42501 y slug intacto (TEN-08, escenario 1)
- [ ] 2.2 Misma suite: `UPDATE` directo como `service_role` → 42501 (TEN-08, escenario 2)
- [ ] 2.3 Misma suite: actualizar otra columna o repetir el slug → éxito (TEN-08, escenario 3)
- [ ] 2.4 Misma suite: `rename_tenant_slug_v1` como `service_role` con referencia y motivo → slug cambiado y fila de auditoría con valores anterior y nuevo (TEN-08, escenario 4)
- [ ] 2.5 Misma suite: procedimiento sin referencia, con slug reservado o duplicado, o desde `authenticated` → rechazo y slug intacto; `UPDATE`/`DELETE` sobre la auditoría → rechazo (TEN-08, escenario 5)
- [ ] 2.6 Añadir la suite al job Database de `.github/workflows/release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`
- [ ] 2.7 Comprobar que `release_gate_security_invariants.sql` sigue en verde con la función y la tabla nuevas

## 3. Verificación y cierre

- [x] 3.1 Búsqueda de escrituras a `tenants.slug` en `app/`, `lib/`, `scripts/`, `supabase/seeds/`, `supabase/tests/`, `e2e/`, `infra/` y `ci/` sin resultados (02/12/2026); repetir al implementar
- [ ] 3.2 Actualizar `docs/sdd-baseline/evidence/platform-tenancy.md` (fila TEN-08, disponibilidad por entorno) y marcar OQ-09 como resuelta
- [ ] 3.3 Archivar el change en la misma PR que el código y revisar el `Purpose`
- [ ] 3.4 Staging: aplicar la migración y registrar verificación; Production solo con autorización expresa y backup B1.3
