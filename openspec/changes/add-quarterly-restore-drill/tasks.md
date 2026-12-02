## 1. Decisión

- [ ] 1.1 Ruben decide el destino temporal (PostgreSQL 17 efímero en el runner o proyecto Supabase temporal) y el responsable del simulacro

## 2. Runbook

- [ ] 2.1 Escribir `infra/backup-runner/RESTORE-DRILL.md`: descarga del lote, verificación de hashes y manifiesto, restauración, comprobaciones por esquema, destrucción del entorno
- [ ] 2.2 Plantilla de evidencia con lote, fecha, comprobaciones y resultado (OPS-08)

## 3. Primer simulacro (requiere autorización expresa)

- [ ] 3.1 Ejecutar el primer simulacro con el último lote B1.3 y registrar el resultado
- [ ] 3.2 Actualizar la fila OPS-07 y OPS-08 de `docs/sdd-baseline/evidence/ops-release.md` y cerrar OQ-37
