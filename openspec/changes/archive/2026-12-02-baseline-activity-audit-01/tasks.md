## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] ACT-01: `supabase/tests/phase13_order_lifecycle.sql`, `phase15_order_concurrency.sql`, `phase51_order_lines.sql`
- [x] ACT-02: `supabase/tests/phase34_quotes_operational_access.sql`, `supabase/tests/tamara_operational_access.sql`
- [x] ACT-03: `lib/activity/view.test.ts`, `lib/activity/filters.test.ts`
- [x] ACT-04: `lib/activity/filters.test.ts`, `lib/activity/format.test.ts`
- [x] ACT-05: `lib/activity/order-work-activity.test.ts`, `supabase/tests/phase62_order_work_sequence_v1.sql`, `phase61_order_notes_v1.sql`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/activity-audit.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
