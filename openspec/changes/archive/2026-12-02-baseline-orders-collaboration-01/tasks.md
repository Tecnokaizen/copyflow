## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] COL-01: `supabase/tests/phase63_order_features_isolation.sql`, `phase61_order_notes_v1.sql`, `phase62_order_work_sequence_v1.sql`
- [x] COL-02: `supabase/tests/phase61_order_notes_v1.sql`, `phase62_order_work_sequence_v1.sql`, `lib/orders/notes.test.ts`
- [x] COL-03: `supabase/tests/phase61_order_notes_v1.sql`, `phase61_order_notes_concurrency.sh`
- [x] COL-04: `supabase/tests/phase61_order_notes_v1.sql`, `phase61_order_notes_concurrency.sh`
- [x] COL-05: `supabase/tests/phase62_order_work_sequence_v1.sql`, `phase62_order_work_sequence_concurrency.sh`
- [x] COL-06: `supabase/tests/phase67_order_work_sequence_auto_finish.sql`, `phase67_order_work_sequence_auto_finish_concurrency.sh`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/orders-collaboration.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
