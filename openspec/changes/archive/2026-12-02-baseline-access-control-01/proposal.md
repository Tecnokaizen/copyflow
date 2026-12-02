## Why

La capacidad `access-control` (roles, invitaciones, último owner y transferencia de propiedad) decide quién puede hacer qué en cada tenant y no tiene spec vigente. Hay que fijar el comportamiento implementado en `main`, incluidas las correcciones SEC-2 ya aplicadas en Production, antes de cualquier cambio de permisos.

## What Changes

- Se crea la spec `access-control` con 6 requisitos (ACC-01…ACC-06) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: la baseline no recoge la matriz de permisos por rol de las tablas (fuera de alcance mínimo) ni crea preguntas nuevas: el riesgo R-04 de la auditoría (cuenta huérfana) quedó cerrado por SEC-2 y se refleja en ACC-03 y ACC-04.
- Matriz de evidencias en `docs/sdd-baseline/evidence/access-control.md`.

## Capabilities

### New Capabilities
- `access-control`: Control de acceso de los usuarios de una organización de Gestcopy: roles, invitaciones, protección del último propietario y transferencia explícita de la propiedad.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: ACC-01…ACC-06 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
