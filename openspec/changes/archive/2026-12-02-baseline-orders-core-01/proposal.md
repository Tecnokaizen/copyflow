## Why

La capacidad `orders-core` (alta, versionado, archivado y escritura controlada de pedidos) no tiene spec vigente y es la columna del producto. Hay que fijar el comportamiento ya implementado en `main` (`f3084b1`) antes de proponer cambios como el desarchivado.

## What Changes

- Se crea la spec `orders-core` con 6 requisitos (ORD-01…ORD-06) que describen **solo comportamiento ya implementado**, verificado contra el código de `main` y el catálogo de Production (solo lectura, 02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: la ausencia de desarchivado y de aviso de saldo (OQ-20) y el alta sin idempotencia (OQ-21) quedan en `docs/sdd-baseline/open-questions.md`.
- Matriz de evidencias en `docs/sdd-baseline/evidence/orders-core.md`.

## Capabilities

### New Capabilities
- `orders-core`: alta, concurrencia optimista, ciclo de vida y archivado de pedidos por tenant.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad P0 · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: ORD-01…ORD-06 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si `main` avanza sobre `app/api/orders/**`, `lib/orders/**` o las migraciones de pedidos.
