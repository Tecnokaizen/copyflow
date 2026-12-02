## Why

Hay backups reales de Production con manifiesto completo (30/11 y 01/12) y un simulacro de restauración en CI con datos propios, pero nadie ha restaurado un dump real de Production. Un backup que nunca se restaura no acredita recuperación. El arquitecto decidió el 02/12/2026 preparar una propuesta de restauración trimestral en un entorno temporal aislado.

## What Changes

- `OPS-08` (nuevo): cada trimestre se restaura el último backup B1.3 verificado en un entorno temporal aislado, se comprueban esquemas, migraciones y recuentos frente al manifiesto, se registra el resultado y se destruye el entorno.
- Runbook `infra/backup-runner/RESTORE-DRILL.md` con destino, comprobaciones, plantilla de evidencia y criterio de éxito.
- El destino nunca es Production ni Staging, no usa credenciales de escritura de Production y no envía correos ni llama a Stripe. Los datos restaurados se tratan como datos reales y el entorno se destruye al terminar.
- Fuera de alcance: automatizar el simulacro y cualquier cambio del backup.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `ops-release`: se añade `OPS-08`.

## Impact

- Prioridad P1 · nivel **N2** (restauración de datos reales: decide Ruben el destino y autoriza cada ejecución) · clase de merge **M-A** para el runbook y la spec; cada simulacro exige autorización expresa de Ruben.
- Requisitos afectados: OPS-08 (`ADDED`); completa la evidencia de OPS-07. Resuelve OQ-37 al archivarse.
- Sin migración y sin cambios de runtime. Coste y destino por decidir: una instancia PostgreSQL 17 efímera en el runner de backups o un proyecto Supabase temporal.
- Solapes: `infra/backup-runner/**` con cualquier cambio del runner; el orden lo fija el arquitecto.
