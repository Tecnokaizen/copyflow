## 1. Redacción y verificación

- [x] 1.1 Verificar OPS-01…OPS-07 contra `main` (`f3084b1`)
- [x] 1.2 Registrar OQ-31 y OQ-33 en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] 2.1 OPS-01/02: `ci/release-gate/migration-guard.test.ts`, `check-migrations.ts` (job App)
- [x] 2.2 OPS-03/04: `ci/release-gate/production-safety.test.ts`
- [x] 2.3 OPS-05: `ci/release-gate/db-suite-coverage.test.ts`, `supabase/tests/MANUAL_SUITES.md`
- [x] 2.4 OPS-06: `lib/supabase/production-guard.test.ts`
- [x] 2.5 OPS-07: `infra/backup-runner/backup-runner.test.ts`, `backup-runner.recovery.test.sh` (job Backup recovery B1.3)

## 3. Cierre

- [x] 3.1 Crear `docs/sdd-baseline/evidence/ops-release.md`
- [x] 3.2 `npm run spec:validate` en verde
- [x] 3.3 Archivar el change y reescribir el `Purpose` de la spec creada
