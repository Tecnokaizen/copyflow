## Why

La capacidad `files-storage` (subida, límites, cuota y borrado de archivos) almacena documentación de clientes y no tiene spec vigente. Hay que fijar el comportamiento implementado en `main` antes de decidir el comportamiento sin cuota configurada (OQ-06).

## What Changes

- Se crea la spec `files-storage` con 6 requisitos (FIL-01…FIL-06) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: el comportamiento sin cuota configurada (OQ-06, «fail-open» cuando el límite es NULL) no se convierte en requisito. En Production los tres planes tienen cuota; el caso sin suscripción sigue sin decidir.
- Matriz de evidencias en `docs/sdd-baseline/evidence/files-storage.md`.

## Capabilities

### New Capabilities
- `files-storage`: Archivos de pedido y presupuesto de Gestcopy en Cloudflare R2: subida en tres pasos con capacidad firmada, límites por archivo y cuota del plan, y borrado recuperable con cola y limpieza diaria.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: FIL-01…FIL-06 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
