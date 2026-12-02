# Matriz de evidencias — `clients`

Spec: `openspec/specs/clients/spec.md` (tras archivar `baseline-clients-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success (`npx tsx --test` y suites SQL listadas en `.github/workflows/release-gate.yml`).

Cobertura: **Parcial** (5 requisitos de la baseline mínima). Fuera de la baseline: búsqueda trigram, actividad y presupuestos del cliente, y borrado o exportación de datos personales.

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| CLI-01 | N0 · baseline-clients-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app + BD (384 clientes, 02/12/2026) | BD: `check_client_duplicates`, `create_client_v2`, `update_client_v2` (migraciones `20260907171432`, `20261016100000`) · App: `app/api/clients/route.ts`, `app/api/clients/[id]/route.ts` · Test: `phase48_clients_address.sql`, `pedido_v2.sql` |
| CLI-02 | N0 · baseline-clients-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: BD | BD: columna `clients.address` (migración `20261016100000`) · Test: `phase48_clients_address.sql` |
| CLI-03 | N0 · baseline-clients-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: BD (esquema `imports_private`, 2 tablas) | BD: `client_import_create_batch` y RPC `client_import_*` (migración `20261016120000`) · App: `CLIENT_IMPORT_FEATURE_CODE` (`lib/imports/clients/feature.ts`), `app/api/imports/clients/*` · Test: `phase50_clients_import.sql`, `security.test.ts` |
| CLI-04 | N0 · baseline-clients-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app | App: `CLIENT_IMPORT_MAX_*` (`lib/imports/clients/limits.ts`), `xlsx-guard.ts` · Test: `parse-file.test.ts`, `security.test.ts` |
| CLI-05 | N0 · baseline-clients-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app + BD | BD: `client_import_stage_rows`, `client_import_set_strategy`, `client_import_set_row_decisions`, `client_import_commit_chunk`, `client_import_finalize`, `client_import_revert`, `client_import_report` (migraciones `20261016121000`…`20261016125500`) · Test: `phase50_clients_import.sql`, `phase50_clients_import_concurrency.sh`, `review.test.ts` |
