# Matriz de evidencias — `ops-release`

Spec: `openspec/specs/ops-release/spec.md` (tras archivar `baseline-ops-release-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success (jobs App, Database y Backup recovery B1.3).

Cobertura: **Parcial** (7 requisitos de la baseline mínima). Fuera de esta baseline: regla `public-grant` y privilegios por defecto (OQ-31) y suites SQL fuera de CI (OQ-33).

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| OPS-01 | N0 · baseline-ops-release-01 | Implementado (`f3084b1`) | PASS (02/12/2026, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), job App) | Git/CI (no aplica a Production) | App: `checkMigrationChanges`, `MIGRATIONS_DIR` (`ci/release-gate/migration-guard.ts`), `ci/release-gate/check-migrations.ts` · Test: `ci/release-gate/migration-guard.test.ts` |
| OPS-02 | N0 · baseline-ops-release-01 | Implementado (`f3084b1`) | PASS (ídem) | Git/CI | App: `RULES`, `NON_WAIVABLE`, `blockingFindings` (`migration-guard.ts`) · Test: `migration-guard.test.ts` (exención con y sin motivo, DO anónimos, cuerpos de función) |
| OPS-03 | N0 · baseline-ops-release-01 | Implementado (`f3084b1`) | PASS (ídem) | Git/CI | App: `checkWorkflow`, `FORBIDDEN_WORKFLOW_PATTERNS`, `STAGING_E2E_WORKFLOW` (`ci/release-gate/production-safety.ts`) · Test: `production-safety.test.ts` («every workflow in the repository is production-safe») |
| OPS-04 | N0 · baseline-ops-release-01 | Implementado (`f3084b1`) | PASS (ídem) | Git/CI | App: `checkTrackedFile`, `PROTECTED_PROJECT_REFS`, `checkTrackedSymlinks` · Test: `production-safety.test.ts` |
| OPS-05 | N0 · baseline-ops-release-01 | Implementado (`f3084b1`) | PASS (ídem) | Git/CI | App: `supabase/tests/MANUAL_SUITES.md` · Test: `ci/release-gate/db-suite-coverage.test.ts` |
| OPS-06 | N0 · baseline-ops-release-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: app (el despliegue Vercel Production queda exento por diseño) | App: `assertProductionDatabaseAllowed`, `isProductionSupabaseUrl`, `PRODUCTION_DATABASE_OVERRIDE` (`lib/supabase/production-guard.ts`), invocado desde `next.config.ts` · Test: `lib/supabase/production-guard.test.ts` |
| OPS-07 | N0 · baseline-ops-release-01 | Implementado (`f3084b1`) | PASS en CI (ídem, jobs App y Backup recovery B1.3). Ejecución real contra B2 y Production: no verificada en esta sesión | Documentado, no verificado (runner en Coolify, fuera de Git; `docs/SUR4-PLAN-PUBLICACION.md`, `docs/OPS-CIERRE-P0-OCT-2026.md`) | Infra: `infra/backup-runner/scripts/`, `Dockerfile` · Test: `infra/backup-runner/backup-runner.test.ts`, `backup-runner.recovery.test.sh` |
