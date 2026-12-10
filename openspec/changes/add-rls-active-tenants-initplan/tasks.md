## 1. Revisión y autorización (bloqueante)

- [x] 1.1 Revisión técnica del arquitecto (N1): NO-GO de SDD-046 sobre `6ec585d` atendido; revisión favorable condicionada del SHA corregido `7cf45bc` (SDD-047, 10/12/2026), condiciones atendidas en esta rama
- [x] 1.2 Autorización de Ruben (N2, RLS): SDD-045, solo implementación y pruebas en entornos aislados
- [x] 1.2b Autorización expresa de Ruben para Staging (SDD-048, 10/12/2026): aplicar solo `20261204130000` en Supabase Staging (`gestcopy-staging`), validar y, si falla una garantía, rollback y reparación del historial. Sin merge ni Production

## 2. Medición adicional previa (sin migración)

- [x] 2.1 Repetir 5.000, 15.000 y 50.000 pedidos por tenant con tablas persistentes en un entorno aislado local con datos sintéticos, con `EXPLAIN (ANALYZE, BUFFERS)` de la política actual y de la alternativa (E1)
- [ ] 2.1b Repetir 15.000 y 50.000 pedidos por tenant en un entorno Supabase representativo: **aplazada** por decisión de SDD-047 (no se crea otro proyecto Supabase por ahora). Consecuencia: el umbral de 500 ms a 50.000 pedidos sigue sin acreditar (R1) y #212 sigue en NO-GO; no bloquea la aplicación en Staging de esta migración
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
- [x] 4.3b `EXPLAIN ANALYZE` en Staging con la migración aplicada, antes y después: `InitPlan` en `orders` y `clients`, sin `is_tenant_member` por fila; recuento de 45.370 clientes 21.487 → 11 ms, búsqueda de clientes 16.062 → 1.525 ms, búsqueda de pedidos con cliente 129 → 8,9 ms (`evidence/resultado_staging_aplicacion.txt`, 10/12/2026)
- [x] 4.8 Equivalencia sobre los datos reales de Staging: filas visibles de los 17 usuarios con membresía y de un usuario sin membresía, idénticas antes y después de aplicar (recuento y md5 de ids de pedidos, clientes por tenant); phase80 en Staging: PASS, sin residuos
- [x] 4.4 Release gate completo (App, Database, Specs, Backup recovery B1.3, kiosk-database) sobre `02c284a` ([run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106)) y evidencia registrada en `evidence/trazabilidad.md`, `evidence/resultado_ciclo_ci.txt` y la matriz de `platform-security`; el CI del commit final de documentación se recoge en el comentario de #218

## 5. Promoción

- [x] 5.1 Aplicar en Staging y ejecutar el release gate y los E2E: release gate de `b413f07` en verde ([run 48564138868](https://github.com/Tecnokaizen/copyflow/actions/runs/48564138868)); migración `20261204130000` aplicada el 10/12/2026 con su fila de historial (SDD-048); E2E de Staging en verde antes ([run 48562549094](https://github.com/Tecnokaizen/copyflow/actions/runs/48562549094)) y después ([run 48566374958](https://github.com/Tecnokaizen/copyflow/actions/runs/48566374958)); rollback no necesario
- [ ] 5.2 Backup B1.3 de menos de 2 h, autorización de Ruben, migración en Production y consulta de verificación de solo lectura (no autorizada; SDD-048 excluye Production)
