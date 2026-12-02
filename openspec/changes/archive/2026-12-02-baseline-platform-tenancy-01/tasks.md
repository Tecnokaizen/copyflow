## 1. Redacción y verificación

- [x] 1.1 Verificar TEN-01…TEN-07 contra el código de `main` (`f3084b1`) y el catálogo de Production (solo lectura)
- [x] 1.2 Registrar hallazgos sospechosos en `docs/sdd-baseline/open-questions.md` (OQ-09…OQ-12)

## 2. Pruebas

- [x] 2.1 Escenarios de TEN-01/02/03 cubiertos por `lib/tenant/trusted-host.test.ts` (verificación a registrar en la matriz)
- [x] 2.2 Escenarios de TEN-04/05/06 cubiertos por `supabase/tests/phase31_tenant_provisioning_state.sql` y `phase25_paid_onboarding.sql`
- [x] 2.3 Escenario de TEN-07 cubierto por `ci/release-gate/api-route-guards.test.ts`

## 3. Cierre

- [x] 3.1 Crear `docs/sdd-baseline/evidence/platform-tenancy.md` con disponibilidad por requisito
- [x] 3.2 `npm run spec:validate` en verde
- [x] 3.3 Archivar el change y reescribir el `Purpose` de la spec creada
