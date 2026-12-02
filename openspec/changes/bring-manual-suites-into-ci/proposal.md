## Why

Cuatro suites quedan fuera de CI según `MANUAL_SUITES.md`: `phase2a_users_permissions`, `quick_order_layout_v1`, `phase7_team_roles_operative` (falla en CI con `not authenticated`) y `phase58_order_direct_write_guard_api`. Las capacidades que cubren, permisos de usuario, equipo operativo, layout de pedido rápido y guarda de escritura directa, no tienen verificación registrada en la matriz de evidencias. Hay que integrarlas o justificar su permanencia.

## What Changes

- `OPS-05` (modificado): una suite manual MUST tener, además de un motivo, un responsable y una fecha de revisión, y la matriz de evidencias no cuenta su resultado como verificación hasta que se ejecute en CI.
- Corregir `phase7_team_roles_operative` para que se ejecute en CI (autenticación del fixture) e integrar `quick_order_layout_v1` y `phase2a_users_permissions` si no dependen de entorno externo.
- `phase58_order_direct_write_guard_api` se mantiene manual si exige un servidor HTTP; se justifica y se programa su revisión.
- Sin cambios de runtime ni migraciones; solo `supabase/tests`, workflows y `MANUAL_SUITES.md`.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `ops-release`: se modifica `OPS-05`.

## Impact

- Prioridad P1 · nivel **N1** · clase de merge **M-A** (tests y CI sin runtime) con CI verde y revisión del arquitecto.
- Requisitos afectados: OPS-05 (`MODIFIED`).
- Sin migración. Al integrar cada suite, se actualiza la fila de `team-operative`, `catalogs-settings`, `access-control` y `orders-core` en `docs/sdd-baseline/evidence/`.
- Solapes: `.github/workflows/release-gate.yml` y `ci/release-gate/db-suite-coverage.test.ts` con cualquier change que añada suites; el orden lo fija el arquitecto.
