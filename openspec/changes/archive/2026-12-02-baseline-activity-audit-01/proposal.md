## Why

La capacidad `activity-audit` registra quién hizo qué en cada organización a partir de triggers de base de datos. Es la única traza de cambios de pedidos, clientes y presupuestos y no tiene spec vigente.

## What Changes

- Se crea la spec `activity-audit` con 5 requisitos (ACT-01…ACT-05) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: la retención y purga de la actividad, la actividad de acciones de plataforma (operador, service role) y que la feature de plan `activity_log` es solo catálogo (DB-H) no se especifican como requisito.
- Matriz de evidencias en `docs/sdd-baseline/evidence/activity-audit.md`.

## Capabilities

### New Capabilities
- `activity-audit`: Registro de actividad de una organización de Gestcopy: eventos alimentados por triggers, solo lectura para roles de gestión, con listado paginado y filtros por entidad, acción, actor y fechas.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: ACT-01…ACT-05 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
