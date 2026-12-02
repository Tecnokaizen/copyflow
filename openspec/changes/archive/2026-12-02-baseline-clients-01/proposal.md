## Why

La capacidad `clients` (altas, duplicados e importación masiva) gestiona datos personales de clientes y no tiene spec vigente. Hay que fijar el comportamiento implementado en `main` antes de ampliar la importación o los permisos.

## What Changes

- Se crea la spec `clients` con 5 requisitos (CLI-01…CLI-05) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: el borrado y la anonimización de clientes (RGPD) no figuran en el código observado y no se convierten en requisito.
- Matriz de evidencias en `docs/sdd-baseline/evidence/clients.md`.

## Capabilities

### New Capabilities
- `clients`: Clientes de una organización de Gestcopy: alta con control de duplicados y dirección opcional, y la importación por lotes CSV/XLSX con revisión, confirmación por bloques y reversión.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: CLI-01…CLI-05 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
