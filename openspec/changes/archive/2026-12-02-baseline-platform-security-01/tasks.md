## 1. Redacción y verificación

- [x] 1.1 Verificar SCY-01…SCY-07 contra `main` (`f3084b1`) y el catálogo de Production (solo lectura)
- [x] 1.2 Registrar OQ-30 y OQ-32 en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] 2.1 SCY-01…SCY-06: `supabase/tests/release_gate_security_invariants.sql` (job Database), `ci/release-gate/migration-guard.test.ts`
- [x] 2.2 SCY-07: `ci/release-gate/api-route-guards.test.ts`

## 3. Cierre

- [x] 3.1 Crear `docs/sdd-baseline/evidence/platform-security.md`
- [x] 3.2 `npm run spec:validate` en verde
- [x] 3.3 Archivar el change y reescribir el `Purpose` de la spec creada
