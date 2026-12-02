## Why

La capacidad `catalogs-settings` gobierna servicios, estados, canales, tiendas y ajustes de una organización, y reserva el canal `kiosk`. No tiene spec vigente y los pedidos dependen de su estado inicial y de la identidad de sus catálogos.

## What Changes

- Se crea la spec `catalogs-settings` con 6 requisitos (CAT-01…CAT-06) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: el borrado de servicios, categorías y estados en uso, y los permisos exactos de cada ajuste de organización fuera del layout rápido no se especifican en esta baseline.
- Matriz de evidencias en `docs/sdd-baseline/evidence/catalogs-settings.md`.

## Capabilities

### New Capabilities
- `catalogs-settings`: Catálogos operativos y ajustes de una organización de Gestcopy: servicios, estados de pedido, canales de entrada y tiendas con identidad inmutable, un único estado inicial y escritura reservada a roles de gestión.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: CAT-01…CAT-06 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
