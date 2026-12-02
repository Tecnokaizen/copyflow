## 1. Migración (requiere autorización independiente para Production)

- [x] 1.1 Crear `supabase/migrations/20261203110000_order_unarchive_balance_guard_v1.sql`: `unarchive_order_v1`, `archive_order_v2` y el trigger `tg_activity_log_order_unarchived`, con `search_path` vacío y `EXECUTE` solo para roles de cliente
- [x] 1.2 Crear `supabase/rollbacks/20261203110000_order_unarchive_balance_guard_v1.sql` (`DROP TRIGGER` y `DROP FUNCTION` de los objetos nuevos y restauración literal de `archive_order`, con la advertencia de que reabre la vía sin guarda)
- [ ] 1.3 Comprobar que el desarchivado registra `order.unarchived` en `activity_log` (mismo patrón que `tg_activity_log_order_archived`)

## 2. Aplicación

- [x] 2.1 Ruta `PATCH /api/orders/[id]/unarchive` que usa la RPC y toma el tenant del contexto
- [x] 2.2 Llamar a `archive_order_v2` desde `executeArchiveOrder`, mapear `pending_balance` a 409 y aceptar `?confirm_pending_balance=true`
- [x] 2.3 Diálogo de confirmación de saldo al archivar y acción «Desarchivar» en la ficha

## 3. Pruebas (una por escenario)

- [ ] 3.1 `supabase/tests/phase73_order_unarchive_balance_guard.sql`: archivar con saldo sin confirmar → `pending_balance` y sin cambios (ORD-03)
- [ ] 3.2 Misma suite: archivar con saldo confirmado → archivado; sin saldo → archivado sin confirmación (ORD-03)
- [ ] 3.3 Misma suite: desarchivar como admin → editable de nuevo; como manager o staff → 42501; repetir → replay (ORD-07)
- [ ] 3.3b Misma suite: con cobros y justificante, el desarchivado conserva referencia, estado, cobros, justificantes y actividad previa (ORD-07)
- [x] 3.4 Pruebas de la ruta y de `executeArchiveOrder` en `lib/orders/archive-api.test.ts`; UI en `lib/orders/unarchive-ux.test.ts`
- [x] 3.5 Añadir la suite al job Database de `release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`

## 4. Verificación y cierre

- [ ] 4.1 Actualizar `docs/sdd-baseline/evidence/orders-core.md` (ORD-03 y ORD-07, disponibilidad por entorno) y marcar OQ-20 como resuelta
- [ ] 4.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
- [ ] 4.3 Staging: aplicar la migración y registrar verificación; Production solo con autorización expresa y backup B1.3
