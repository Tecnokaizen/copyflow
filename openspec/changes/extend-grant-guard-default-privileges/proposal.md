## Why

El escaneo de migraciones detecta `GRANT … TO anon` o `PUBLIC`, pero no `ALTER DEFAULT PRIVILEGES … GRANT … TO anon`, que concede privilegios a todas las tablas futuras. Esa vía, y los privilegios estructurales (REFERENCES, TRIGGER, MAINTAIN), quedan fuera de la regla `public-grant`, y no hay barrera en CI que impida reintroducir la situación de OQ-30 desde una migración.

## What Changes

- `OPS-02` (modificado): el escaneo de migraciones también marca `ALTER DEFAULT PRIVILEGES` que concedan a `anon` o `PUBLIC` y los `GRANT` de REFERENCES, TRIGGER o MAINTAIN a esos roles, con la misma excepción motivada que el resto salvo la regla de `search_path`.
- Actualización de `ci/release-gate/migration-guard.ts` y de sus pruebas.
- Sin cambios de runtime, migraciones ni datos.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `ops-release`: se modifica `OPS-02`.

## Impact

- Prioridad P1 · nivel **N1** · clase de merge **M-A** (solo CI sin runtime) con CI verde y revisión del arquitecto.
- Requisitos afectados: OPS-02 (`MODIFIED`).
- Sin migración.
- Solapes: `ci/release-gate/migration-guard.ts` con `revoke-anon-structural-table-privileges` (que toca la invariante SQL, no esta regla); el orden lo fija el arquitecto.
