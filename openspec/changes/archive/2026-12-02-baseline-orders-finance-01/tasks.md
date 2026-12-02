## 1. Redacción y verificación

- [x] 1.1 Verificar FIN-01…FIN-04 contra el código de `main` (`f3084b1`) y el catálogo de Production (solo lectura)
- [x] 1.2 Registrar OQ-22 en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] 2.1 FIN-01: `supabase/tests/phase46_order_total_validation.sql`, `phase52_order_total_guard.sql`, `lib/orders/total-route.test.ts`
- [x] 2.2 FIN-02: `supabase/tests/phase45_commercial_operations.sql`, `phase45_order_payments_concurrency.sh`, `lib/orders/payment-routes.test.ts`, `money.test.ts`
- [x] 2.3 FIN-03: `supabase/tests/phase46_payment_receipts.sql`, `phase46_payment_receipts_concurrency.sh`
- [x] 2.4 FIN-04: `supabase/tests/phase66_order_invoice_tracking.sql`, `lib/orders/invoice.test.ts`

## 3. Cierre

- [x] 3.1 Crear `docs/sdd-baseline/evidence/orders-finance.md` con disponibilidad por requisito
- [x] 3.2 `npm run spec:validate` en verde
- [ ] 3.3 Archivar el change y reescribir el `Purpose` de la spec creada
