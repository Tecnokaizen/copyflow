## Why

La capacidad `orders-collaboration` añade post-its y secuencia de trabajo al pedido sin alterar su responsable único. Tiene datos reales en Production y no tiene spec vigente; hay que fijar su comportamiento antes de ampliarlo.

## What Changes

- Se crea la spec `orders-collaboration` con 6 requisitos (COL-01…COL-06) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: la migración `20261028130000` declara que terminar pasos nunca cambia el estado, y el addendum `20261104130000` lo sustituye con el cierre automático; se toma el addendum como vigente. Las features `order_custom_labels` y `order_work_sheet_ficha` quedan fuera de esta baseline.
- Matriz de evidencias en `docs/sdd-baseline/evidence/orders-collaboration.md`.

## Capabilities

### New Capabilities
- `orders-collaboration`: Colaboración sobre los pedidos de Gestcopy: post-its con historial sin texto, secuencia de trabajo de 1 a 10 pasos y cierre automático del pedido, todo detrás de features de plan nacidas apagadas.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: COL-01…COL-06 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
