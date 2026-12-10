## 1. Suite

- [ ] 1.1 Crear `supabase/tests/phase72_activity_log_write_denial.sql`: insert, update y delete como `authenticated` y `anon` deben fallar con permiso denegado (ACT-01)
- [ ] 1.2 En la misma suite, un cambio de pedido genera una fila de actividad del tenant (ACT-01)

## 2. Integración en CI

- [ ] 2.1 Añadir la suite al job Database de `release-gate.yml` y a la cobertura de `db-suite-coverage.test.ts`

## 3. Evidencias

- [ ] 3.1 Actualizar la fila ACT-01 de `docs/sdd-baseline/evidence/activity-audit.md` con la ejecución registrada y cerrar OQ-36
