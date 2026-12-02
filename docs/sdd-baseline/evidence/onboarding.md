# Matriz de evidencias — `onboarding`

Spec: `openspec/specs/onboarding/spec.md` (tras archivar `baseline-onboarding-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success sobre `f3084b1` (job App: `npx tsx --test`; job Database: suites SQL del workflow, entre ellas phase23–29, 31, 32, 55–57 y 60). Despliegue: Vercel Production `dpl_tvKexPPaJMVBMiLoGngf5WGbz2Tp`, `READY`, mismo commit. Esquema: catálogo de Production, solo lectura, 02/12/2026.

Cobertura: **Parcial** (4 requisitos de la baseline). ONB-03 y ONB-04 dependen de Checkout y webhook de Stripe (`billing-plans`); mismo reparo sobre el modo efectivo (OQ-08, OQ-14).

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| ONB-01 | N0 · baseline-onboarding-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, CI Release gate run 46917402187; describe «onboarding fail-closed») | Production: app | App: `app/api/onboarding/route.ts`, `classifyRequestHost` (`lib/tenant/trusted-host.ts`) · Test: `lib/tenant/trusted-host.test.ts` |
| ONB-02 | N0 · baseline-onboarding-01 | Implementado (`f3084b1`) | PASS (ídem; código `organization_limit_reached` mapeado a 409 en `errors.test.ts`) | Production: app + BD | App: `lib/onboarding/errors.ts`, `lib/onboarding/slug.ts` · BD: función `create_organization`, `supabase/tests/phase25_paid_onboarding.sql`, `phase31_tenant_provisioning_state.sql` · Test: `lib/onboarding/errors.test.ts` |
| ONB-03 | N0 · baseline-onboarding-01 | Implementado (`f3084b1`) | PASS (ídem; concurrencia e idempotencia en phase27–29; `ambiguous_pending_tenant` en `paid-onboarding.test.ts`) | Production: app + BD | App: `resolvePendingCommercialTenant` (`lib/onboarding/pending-tenant.ts`), `app/api/onboarding/status/route.ts` · BD: `supabase/tests/phase27_paid_onboarding_concurrency.sql`, `phase28_paid_onboarding_checkout_idempotency.sql`, `phase29_paid_onboarding_checkout_creating_recovery.sql` · Test: `lib/onboarding/paid-onboarding.test.ts` |
| ONB-04 | N0 · baseline-onboarding-01 | Implementado (`f3084b1`) | PASS (ídem; `already_active` y estados no cualificantes en `phase25` y `phase26`) | Production: app + BD | App: `lib/onboarding/activate.ts` · BD: función `activate_tenant_after_billing_v1`, `supabase/tests/phase25_paid_onboarding.sql`, `phase26_paid_onboarding_security.sql` · Test: `lib/onboarding/paid-onboarding.test.ts` |
