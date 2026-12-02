## Why

La spec de `activity-audit` exige que ningún rol de API escriba en `activity_log`, pero ninguna prueba lo afirma: solo consta el privilegio observado en Production, que `authenticated` tiene solo SELECT. El arquitecto decidió el 02/12/2026 incorporar una prueba de denegación de escritura directa. Sin ella, ACT-01 figura como no verificado y una migración podría abrir la tabla sin que CI lo detecte.

## What Changes

- `ACT-01` (modificado): añade el escenario de escritura directa por cualquiera de los roles de API, con insert, update y delete.
- Nueva suite SQL `supabase/tests/phase72_activity_log_write_denial.sql` ejecutada en el job Database del Release gate: inserta, actualiza y borra como `authenticated` y como `anon` y exige denegación, y comprueba que un cambio de pedido sí genera actividad.
- Actualizar la matriz: ACT-01 pasa a PASS al ejecutarse en CI. Sin cambios de runtime ni migraciones.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `activity-audit`: se modifica `ACT-01`.

## Impact

- Prioridad P1 · nivel **N1** · clase de merge **M-A** (suite de pruebas y CI sin runtime) con CI verde y revisión del arquitecto.
- Requisitos afectados: ACT-01 (`MODIFIED`). Resuelve OQ-36 al archivarse.
- Sin migración.
- Solapes: `.github/workflows/release-gate.yml` y `ci/release-gate/db-suite-coverage.test.ts` con `bring-manual-suites-into-ci`; el orden lo fija el arquitecto.
