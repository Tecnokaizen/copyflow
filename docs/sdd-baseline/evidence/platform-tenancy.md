# Matriz de evidencias — `platform-tenancy`

Spec: `openspec/specs/platform-tenancy/spec.md` (tras archivar `baseline-platform-tenancy-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success sobre `f3084b1` (job App: `npx tsx --test`; job Database: suites SQL del workflow). Despliegue: Vercel Production `dpl_tvKexPPaJMVBMiLoGngf5WGbz2Tp`, `READY`, mismo commit. Esquema: catálogo de Production consultado en solo lectura el 02/12/2026 (informe SDD-033 en el Project).

Cobertura: **Parcial** (7 requisitos de la baseline mínima).

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| TEN-01 | N0 · baseline-platform-tenancy-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, CI Release gate run 46917402187; escenarios `forwarded_host_mismatch` y `unauthorized_host` afirmados) | Production: app | App: `classifyRequestHost` (`lib/tenant/trusted-host.ts`) · Test: `lib/tenant/trusted-host.test.ts` |
| TEN-02 | N0 · baseline-platform-tenancy-01 | Implementado (`f3084b1`) | PASS (ídem; test «rejects nested, reserved and malformed-slug hosts») | Production: app | App: `authorizeHostname` (`lib/tenant/hostname.ts`) · Test: `lib/tenant/trusted-host.test.ts` |
| TEN-03 | N0 · baseline-platform-tenancy-01 | Implementado (`f3084b1`) | PASS (ídem; describe «proxy host gate», rutas exactas sin prefijo) | Production: app | App: `proxy.ts`, `HOST_GATE_EXEMPT_PATHS`, `untrustedHostResponse` · Test: `lib/tenant/trusted-host.test.ts` |
| TEN-04 | N0 · baseline-platform-tenancy-01 | Implementado (`f3084b1`) | Parcial: test de contrato por lectura de fuente; sin test funcional directo de `getCurrentTenant` | Production: app | App: `getCurrentTenant` (`lib/tenant/current-tenant.ts`), `getCurrentContext` · Test: `lib/tenant/trusted-host.test.ts` |
| TEN-05 | N0 · baseline-platform-tenancy-01 | Implementado (`f3084b1`) | Parcial: PASS en contrato de `proxy.ts` y estado de aprovisionamiento (`phase31_tenant_provisioning_state`); sin test E2E de la redirección | Production: app + BD | App: `proxy.ts`, `resolveInactiveTenantState` (`lib/tenant/inactive-gate.ts`), `app/tenant-inactive/page.tsx` · BD: `tenants.provisioning_state`, `tenants_pending_billing_requires_inactive`, `trg_tenants_active_immutable` · Test: `phase31_tenant_provisioning_state.sql`, `lib/onboarding/paid-onboarding.test.ts` |
| TEN-06 | N0 · baseline-platform-tenancy-01 | Implementado (`f3084b1`) | **No ejecutada**: sin test de los escenarios slug reservado ni slug duplicado | Production: app + BD (restricciones `tenants_slug_format`, `tenants_slug_unique` y lista reservada de `create_organization` verificadas en catálogo de Production el 02/12/2026) | BD: `tenants_slug_format`, `tenants_slug_unique`, `create_organization` · App: `lib/onboarding/slug.ts` |
| TEN-07 | N0 · baseline-platform-tenancy-01 | Implementado (`f3084b1`) | PASS (ídem; `ci/release-gate/api-route-guards.test.ts`) | Production: app | App: guards (`getCurrentContext`, `requireCurrentAccess`, `requireQuotesAccess`, `requireOrganizationEditor`) · Test: `ci/release-gate/api-route-guards.test.ts` |
