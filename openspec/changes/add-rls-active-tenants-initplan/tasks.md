## 1. Revisión y autorización (bloqueante)

- [ ] 1.1 Revisión técnica del arquitecto (N1)
- [ ] 1.2 Autorización de Ruben (N2, RLS)

## 2. Medición adicional previa (sin migración)

- [ ] 2.1 Repetir 15.000 y 50.000 pedidos por tenant con tablas reales en un entorno desechable (no Staging compartido ni Production), con `EXPLAIN (ANALYZE, BUFFERS)` de la política actual y de la alternativa
- [ ] 2.2 Medir el p95 del endpoint completo de búsqueda con autenticación y carga representativa

## 3. Migración (requiere autorización independiente para Production)

- [ ] 3.1 Crear `supabase/migrations/2026120xxxxxxx_orders_clients_select_active_tenant_ids_v1.sql` (función, grants, dos políticas) según `design.md`
- [ ] 3.2 Crear el script de rollback en `supabase/rollbacks/`

## 4. Pruebas

- [ ] 4.1 Prueba SQL de equivalencia con `is_active_tenant_member`: miembro activo, membresía inactiva, tenant inactivo, sin membresía, varios tenants y sin sesión (SCY-10)
- [ ] 4.2 Prueba de que `anon` no puede ejecutar `active_tenant_ids()` y de que la función tiene `search_path` vacío (SCY-05, SCY-10)
- [ ] 4.3 Comprobar con `EXPLAIN` que la función se evalúa como initplan, una vez por sentencia (SCY-10)
- [ ] 4.4 Ejecutar el release gate completo y registrar la evidencia en `docs/sdd-baseline/evidence/platform-security.md`

## 5. Promoción

- [ ] 5.1 Aplicar en Staging y ejecutar el release gate y los E2E
- [ ] 5.2 Backup B1.3 de menos de 2 h, autorización de Ruben, migración en Production y consulta de verificación de solo lectura
