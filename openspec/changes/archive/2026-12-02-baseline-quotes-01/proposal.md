## Why

La capacidad `quotes` (presupuestos, versiones, PDF oficial y conversión a pedido) maneja importes comerciales y no tiene spec vigente. Hay que fijar el comportamiento implementado en `main` antes de cualquier cambio en el flujo comercial.

## What Changes

- Se crea la spec `quotes` con 6 requisitos (QUO-01…QUO-06) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: el alcance de rol dentro del módulo (quién puede enviar, aceptar o convertir además del acceso general) y los estados `pending` y `expired` no se especifican en esta baseline mínima.
- Matriz de evidencias en `docs/sdd-baseline/evidence/quotes.md`.

## Capabilities

### New Capabilities
- `quotes`: Presupuestos de Gestcopy: acceso por feature, creación idempotente, versiones con PDF oficial inmutable, transiciones controladas y conversión idempotente a pedido.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: QUO-01…QUO-06 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
