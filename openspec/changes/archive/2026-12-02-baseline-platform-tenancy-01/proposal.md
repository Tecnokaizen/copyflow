## Why

La capacidad `platform-tenancy` (host → tenant, fallo cerrado, tenant inactivo) no tiene spec vigente y es la base del aislamiento multi-tenant. Antes de proponer `add-tenant-slug-immutability` hace falta fijar el comportamiento ya implementado en `main` (`f3084b1`), del que depende ese change.

## What Changes

- Se crea la spec `platform-tenancy` con 7 requisitos (TEN-01…TEN-07) que describen **solo comportamiento ya implementado**, verificado contra el código de `main` y, para el esquema, contra el catálogo de Production (solo lectura).
- Sin cambios de código, migraciones ni configuración. Los hallazgos sospechosos no son requisitos y se registran en `docs/sdd-baseline/open-questions.md` (OQ-09…OQ-12).
- Matriz de evidencias en `docs/sdd-baseline/evidence/platform-tenancy.md`.

## Capabilities

### New Capabilities
- `platform-tenancy`: resolución de tenant desde host confiable, host gate fail-closed, tenant activo/inactivo, formato y unicidad del slug.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad P0 · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: TEN-01…TEN-07 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si `main` avanza sobre `lib/tenant/**`, `proxy.ts` o el esquema de `tenants`.
