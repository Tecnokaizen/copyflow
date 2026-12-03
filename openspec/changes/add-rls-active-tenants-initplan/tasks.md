## 1. Revisión y autorización (bloqueante)

- [ ] 1.1 Revisión técnica del arquitecto (N1)
- [x] 1.2 Autorización de Ruben (N2, RLS): SDD-045, solo implementación y pruebas en entornos aislados

## 2. Medición adicional previa (sin migración)

- [x] 2.1 Repetir 5.000, 15.000 y 50.000 pedidos por tenant con tablas persistentes en un entorno aislado local con datos sintéticos, con `EXPLAIN (ANALYZE, BUFFERS)` de la política actual y de la alternativa (E1)
- [ ] 2.1b Repetir 15.000 y 50.000 pedidos por tenant en un proyecto Supabase aislado y desechable (hardware representativo; no Staging compartido ni Production)
- [x] 2.3 Investigar la ejecución de 39 s: plan registrado en el log de Staging (Merge Left Join con recorrido completo de `pc`); reproducción local sin éxito (E5)
- [ ] 2.4 Determinar la causa del cambio de plan de la ejecución de 39 s (estadísticas, `temp_buffers` o plan sin filtro de tenant en el embed)
- [ ] 2.2 Medir el p95 del endpoint completo de búsqueda con autenticación y carga representativa

## 3. Migración (requiere autorización independiente para Production)

- [x] 3.1 Crear `supabase/migrations/20261204130000_orders_clients_select_active_tenant_ids_v1.sql` (función, grants, dos políticas) según `design.md` (implementada; sin aplicar en Staging ni Production)
- [x] 3.2 Crear el script de rollback en `supabase/rollbacks/` (probado en el entorno aislado local)

## 4. Pruebas

- [x] 4.1a Equivalencia en el entorno aislado: miembro activo, membresía inactiva, tenant inactivo, sin membresía, varios tenants, sin sesión, revocación de membresía y de tenant (E2)
- [x] 4.1 Prueba SQL de equivalencia como `supabase/tests/phase80_orders_clients_select_active_tenant_ids.sql`, registrada en el job Database del release gate (SCY-10). Verificada en CI sobre el esquema completo (SHA `cb95c38`, job Database verde); no aplicada en Staging ni Production
- [x] 4.2 Prueba de que `anon` no puede ejecutar `active_tenant_ids()` y de que la función tiene `search_path` vacío (SCY-05, SCY-10): bloque 5 de phase80 e invariantes de seguridad del release gate, verdes en CI (SHA `cb95c38`)
- [x] 4.3a `EXPLAIN` en el entorno aislado: `InitPlan` con `tenant_id = ANY($n)`, 1.423 buffers frente a 35.688 (E1)
- [x] 4.3 `EXPLAIN` con `InitPlan` dentro de phase80 sobre el esquema completo en CI (SCY-10)
- [ ] 4.3b Repetir el `EXPLAIN` en Staging con la migración aplicada (requiere aplicarla; pendiente de autorización)
- [ ] 4.4 Ejecutar el release gate completo y registrar la evidencia en `docs/sdd-baseline/evidence/platform-security.md`

## 5. Promoción

- [ ] 5.1 Aplicar en Staging y ejecutar el release gate y los E2E
- [ ] 5.2 Backup B1.3 de menos de 2 h, autorización de Ruben, migración en Production y consulta de verificación de solo lectura
