## Why

La capacidad `team-operative` separa el personal operativo del acceso al SaaS y fija quién puede ser responsable de un pedido o presupuesto. No tiene spec vigente y `orders-core` y `quotes` dependen de su regla de elegibilidad.

## What Changes

- Se crea la spec `team-operative` con 5 requisitos (TEM-01…TEM-05) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: el comportamiento de `can_receive_orders` para acceso con rol viewer y el borrado de fichas no se especifican. La suite `phase7_team_roles_operative` sigue sin ejecutarse en CI (OQ-33).
- Matriz de evidencias en `docs/sdd-baseline/evidence/team-operative.md`.

## Capabilities

### New Capabilities
- `team-operative`: Personal operativo de una organización de Gestcopy: fichas de trabajador independientes del acceso, vínculo explícito con un usuario y elegibilidad única para ser responsable de pedidos y presupuestos.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: TEM-01…TEM-05 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
