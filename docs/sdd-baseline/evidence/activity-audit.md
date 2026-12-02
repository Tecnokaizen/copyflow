# Matriz de evidencias — `activity-audit`

Spec: `openspec/specs/activity-audit/spec.md` (tras archivar `baseline-activity-audit-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success (`npx tsx --test` y suites SQL listadas en `.github/workflows/release-gate.yml`).

Cobertura: **Parcial** (5 requisitos de la baseline mínima). Fuera de la baseline: feeds por pedido, cliente y presupuesto en detalle, formato de textos de actividad y exportación.

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| ACT-01 | N0 · baseline-activity-audit-01 | Implementado (`f3084b1`) | No ejecutada: ningún test afirma la denegación de escritura a `authenticated`; solo comprobación de privilegios en Production (02/12/2026, solo lectura) (OQ-36) | Production: BD (4.895 filas; `authenticated` solo SELECT; 0 triggers en la tabla; 02/12/2026) | BD: `tg_activity_log_*` (migración `20260907171432`) · Production: privilegios de `activity_log` · Test: `phase13_order_lifecycle.sql`, `phase15_order_concurrency.sql`, `phase51_order_lines.sql` |
| ACT-02 | N0 · baseline-activity-audit-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: BD (política `activity_log_select_supervisors`) | BD: política `activity_log_select_supervisors` (migración `20260908183000`), `list_activity_log` (migración `20261008193000`) · Test: `phase34_quotes_operational_access.sql`, `tamara_operational_access.sql` |
| ACT-03 | N0 · baseline-activity-audit-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app + BD | BD: `list_activity_log` (migración `20261008193000`) · App: `lib/activity/view.ts` · Test: `view.test.ts`, `filters.test.ts` |
| ACT-04 | N0 · baseline-activity-audit-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app + BD | BD: `list_activity_log` (migración `20261008193000`) · App: `ASSIGNEE_ACTIVITY_FILTER` (`lib/activity/filters.ts`) · Test: `filters.test.ts`, `format.test.ts` |
| ACT-05 | N0 · baseline-activity-audit-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app + BD | App: `lib/activity/order-work-activity.ts` · BD: migraciones `20261028120000`, `20261028130000` · Test: `order-work-activity.test.ts`, `phase62_order_work_sequence_v1.sql`, `phase61_order_notes_v1.sql` |
