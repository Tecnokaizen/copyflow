## 1. Redacción y verificación

- [x] 1.1 Verificar BIL-01…BIL-09 contra el código de `main` (`f3084b1`) y el catálogo de Production (solo lectura)
- [x] 1.2 Reconfirmar OQ-02…OQ-05 contra el código actual y registrar OQ-13…OQ-17 en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] 2.1 BIL-01/02/03: `lib/billing/offers.test.ts`, `lib/billing/billing.test.ts`, `supabase/tests/phase60_commercial_plans_pro.sql`
- [x] 2.2 BIL-04/05: `lib/billing/checkout-idempotency.test.ts`, `lib/billing/checkout-settled.test.ts`, `supabase/tests/phase55_billing_checkout_resubscribe.sql`, `phase57_billing_internal_subscription_guard.sql`
- [x] 2.3 BIL-06/07: `supabase/tests/phase24_billing_checkout_webhook.sql`, `phase32_stripe_live_hardening.sql`, `lib/billing/live-hardening.test.ts`, `billing.test.ts`
- [x] 2.4 BIL-08/09: `lib/features/resolve.test.ts`, `supabase/tests/phase60_commercial_plans_pro.sql`, `phase56_billing_storage_capacity.sql`

## 3. Cierre

- [x] 3.1 Crear `docs/sdd-baseline/evidence/billing-plans.md` con disponibilidad por requisito
- [x] 3.2 `npm run spec:validate` en verde
- [x] 3.3 Archivar el change y reescribir el `Purpose` de la spec creada
