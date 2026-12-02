## 1. Redacción y verificación

- [x] 1.1 Verificar ONB-01…ONB-04 contra el código de `main` (`f3084b1`) y el catálogo de Production (solo lectura)
- [x] 1.2 Reconfirmar OQ-05 y registrar los hallazgos en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] 2.1 ONB-01: `lib/tenant/trusted-host.test.ts` (describe «onboarding fail-closed»)
- [x] 2.2 ONB-02/03: `supabase/tests/phase25_paid_onboarding.sql`, `phase27_paid_onboarding_concurrency.sql`, `phase28_paid_onboarding_checkout_idempotency.sql`, `phase29_paid_onboarding_checkout_creating_recovery.sql`, `lib/onboarding/paid-onboarding.test.ts`, `lib/onboarding/errors.test.ts`
- [x] 2.3 ONB-04: `supabase/tests/phase25_paid_onboarding.sql`, `phase26_paid_onboarding_security.sql`, `lib/onboarding/paid-onboarding.test.ts`, `lib/onboarding/errors.test.ts`

## 3. Cierre

- [x] 3.1 Crear `docs/sdd-baseline/evidence/onboarding.md` con disponibilidad por requisito
- [x] 3.2 `npm run spec:validate` en verde
- [ ] 3.3 Archivar el change y reescribir el `Purpose` de la spec creada
