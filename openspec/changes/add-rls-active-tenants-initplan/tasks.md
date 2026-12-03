## 1. Revisión y autorización (bloqueante)

- [ ] 1.1 Revisión técnica del arquitecto (N1): la revisión independiente de SDD-046 dio NO-GO para Staging sobre `6ec585d` (arquitectura aprobada); pendiente nueva revisión del SHA corregido
- [x] 1.2 Autorización de Ruben (N2, RLS): SDD-045, solo implementación y pruebas en entornos aislados

## 2. Medición adicional previa (sin migración)

- [x] 2.1 Repetir 5.000, 15.000 y 50.000 pedidos por tenant con tablas persistentes en un entorno aislado local con datos sintéticos, con `EXPLAIN (ANALYZE, BUFFERS)` de la política actual y de la alternativa (E1)
- [ ] 2.1b Repetir 15.000 y 50.000 pedidos por tenant en un proyecto Supabase aislado y desechable (hardware representativo; no Staging compartido ni Production)
- [x] 2.3 Investigar la ejecución de 39 s: plan registrado en el log de Staging (Merge Left Join con recorrido completo de `pc`); reproducción local sin éxito (E5)
- [ ] 2.4 Determinar la causa del cambio de plan de la ejecución de 39 s (estadísticas, `temp_buffers` o plan sin filtro de tenant en el embed)
- [ ] 2.2 Medir el p95 del endpoint completo de búsqueda con autenticación y carga representativa

## 3. Migración (requiere autorización independiente para Production)

- [x] 3.1 Crear `supabase/migrations/20261204130000_orders_clients_select_active_tenant_ids_v1.sql` (función, grants, dos políticas) según `design.md`: implementada; sin aplicar en Staging ni Production
- [x] 3.2 Crear el script de rollback en `supabase/rollbacks/`
- [x] 3.3 (SDD-046) Precondiciones seguras frente a NULL: política inexistente, `USING` nulo o definición distinta abortan sin cambios (D8): implementado
- [x] 3.4 (SDD-046) `CREATE FUNCTION` sin `OR REPLACE`, precondición de función inexistente y poscondiciones de propietario, `SECURITY DEFINER`, `STABLE`, `search_path` y ACL efectiva (D9): implementado
- [x] 3.5 (SDD-046) Rollback con precondición y poscondición, y tratamiento documentado del historial de migraciones (D10): implementado

## 4. Pruebas

- [x] 4.1a Equivalencia en el entorno aislado local: miembro activo, membresía inactiva, tenant inactivo, sin membresía, varios tenants, sin sesión, revocación de membresía y de tenant (E2)
- [x] 4.3a `EXPLAIN` en el entorno aislado local: `InitPlan` con `tenant_id = ANY($n)`, 1.423 buffers frente a 35.688 (E1)
- [x] 4.1 Prueba SQL phase80 (equivalencia, aislamiento, revocación, permisos, alcance, InitPlan) en el job Database sobre el esquema completo (SCY-10): implementada; verificada: [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a`
- [x] 4.2 Propietario, `SECURITY DEFINER`, `STABLE`, `search_path` y ACL efectiva de `active_tenant_ids()` (phase80 e invariantes del release gate): implementada; verificada: [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a`
- [x] 4.3 `EXPLAIN` con `InitPlan` dentro de phase80 sobre el esquema completo: implementado; verificada: [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a`
- [x] 4.5 (SDD-046) Pruebas negativas de la migración (política inexistente, `USING` nulo, definición distinta, roles distintos, comando distinto, función y sobrecarga preexistentes, fallo a mitad de transacción) sin cambios parciales: implementadas en `phase80_..._cycle.sh`; verificada: [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a`
- [x] 4.6 (SDD-046) Ciclo en CI sobre el esquema completo: originales, migración, phase80, rollback con restauración exacta y función ausente, reaplicación, phase80, y comparación de las definiciones completas de las políticas de escritura: implementado; verificada: [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a`
- [x] 4.7 (SDD-046) Historial de migraciones en una base desechable (`migration up`, `migration repair --status reverted`, `migration up`): implementado en el ciclo; verificada: [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a`
- [ ] 4.3b Repetir el `EXPLAIN` en Staging con la migración aplicada (requiere aplicarla; pendiente de autorización)
- [x] 4.4 Release gate completo (App, Database, Specs, Backup recovery B1.3, kiosk-database) sobre `02c284a` ([run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106)) y evidencia registrada en `evidence/trazabilidad.md`, `evidence/resultado_ciclo_ci.txt` y la matriz de `platform-security`; el CI del commit final de documentación se recoge en el comentario de #218

## 5. Promoción

- [ ] 5.1 Aplicar en Staging y ejecutar el release gate y los E2E
- [ ] 5.2 Backup B1.3 de menos de 2 h, autorización de Ruben, migración en Production y consulta de verificación de solo lectura
