## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] CAT-01: `lib/settings/catalog-access.test.ts`, `supabase/tests/phase20_settings_catalogs.sql`
- [x] CAT-02: `supabase/tests/phase20_settings_catalogs.sql`, `supabase/tests/phase21_services_catalog.sql`
- [x] CAT-03: `lib/settings/order-statuses.test.ts`, `supabase/tests/phase19_order_status_settings.sql`, `phase19_order_status_concurrency.sh`, `phase30_order_statuses_require_initial_security_definer.sql`
- [x] CAT-04: `supabase/tests/phase19_order_status_settings.sql`, `supabase/tests/phase67_order_work_sequence_auto_finish.sql`
- [x] CAT-05: `supabase/tests/phase20_settings_catalogs.sql`
- [x] CAT-06: `lib/settings/quick-order-layout.test.ts`, `lib/settings/quick-order-layout-v2.test.ts`, `lib/settings/order-detail-view.test.ts`, `lib/settings/files.test.ts`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/catalogs-settings.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
