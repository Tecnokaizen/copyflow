## 1. Redacción y verificación

- [x] 1.1 Verificar ORD-01…ORD-06 contra el código de `main` (`f3084b1`) y el catálogo de Production (solo lectura)
- [x] 1.2 Registrar OQ-20 y OQ-21 en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] 2.1 ORD-01: `app/api/orders/route.ts`, `supabase/tests/phase19_order_status_settings.sql`, `pedido_v2.sql`
- [x] 2.2 ORD-02: `lib/orders/concurrency.test.ts`, `supabase/tests/phase15_order_concurrency.sql`
- [x] 2.3 ORD-03/04/05: `lib/orders/archive-api.test.ts`, `lib/orders/archived-immutability.test.ts`, `supabase/tests/phase13_order_lifecycle.sql`, `phase14_order_archived_immutability.sql`
- [x] 2.4 ORD-06: `lib/orders/direct-write-guard.test.ts`, `supabase/tests/phase58_order_direct_write_guard.sql`

## 3. Cierre

- [x] 3.1 Crear `docs/sdd-baseline/evidence/orders-core.md` con disponibilidad por requisito
- [x] 3.2 `npm run spec:validate` en verde
- [ ] 3.3 Archivar el change y reescribir el `Purpose` de la spec creada
