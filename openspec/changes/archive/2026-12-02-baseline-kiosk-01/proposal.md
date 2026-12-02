## Why

La capacidad `kiosk` recibe pedidos de personas sin cuenta y expone RPC al rol anon. Está activa en una organización de Production y no tiene spec vigente; hay que fijar su comportamiento antes de ampliarla o comercializarla.

## What Changes

- Se crea la spec `kiosk` con 6 requisitos (KIO-01…KIO-06) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: el inventario describe Kiosk como «dormido», pero Production tiene un canal `kiosk` activo y un pedido kiosk. No existe feature de plan `kiosk` (DB-F). Las reglas WAF y el secreto en Vault no se verificaron en esta baseline.
- Matriz de evidencias en `docs/sdd-baseline/evidence/kiosk.md`.

## Capabilities

### New Capabilities
- `kiosk`: Kiosk público de Gestcopy: formulario de pedido sin sesión por canal de entrada opt-in, con petición firmada, admisión limitada, permiso de un solo uso y alta idempotente del pedido.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: KIO-01…KIO-06 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
