## Why

La capacidad `orders-finance` (total, cobros, justificantes y seguimiento de factura) no tiene spec vigente y maneja dinero del cliente final. Hay que fijar el comportamiento ya implementado en `main` (`f3084b1`) antes de tocar archivado o saldos.

## What Changes

- Se crea la spec `orders-finance` con 4 requisitos (FIN-01…FIN-04) que describen **solo comportamiento ya implementado**, verificado contra el código de `main` y el catálogo de Production (solo lectura, 02/12/2026).
- Sin cambios de código, migraciones ni configuración. No se emiten facturas: solo hay seguimiento.
- Lo sospechoso no es requisito: que un justificante solo pueda enlazarlo quien lo subió queda en OQ-22.
- Matriz de evidencias en `docs/sdd-baseline/evidence/orders-finance.md`.

## Capabilities

### New Capabilities
- `orders-finance`: total del pedido, entregas a cuenta, justificantes y seguimiento de factura.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad P0 · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: FIN-01…FIN-04 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si `main` avanza sobre `app/api/orders/[id]/payments/**`, `total/**`, `lib/orders/collection.ts` o las migraciones de cobros.
