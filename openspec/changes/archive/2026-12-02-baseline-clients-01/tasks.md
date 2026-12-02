## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] CLI-01: `supabase/tests/phase48_clients_address.sql`, `pedido_v2.sql`
- [x] CLI-02: `supabase/tests/phase48_clients_address.sql`
- [x] CLI-03: `supabase/tests/phase50_clients_import.sql`, `lib/imports/clients/security.test.ts`
- [x] CLI-04: `lib/imports/clients/parse-file.test.ts`, `lib/imports/clients/security.test.ts`
- [x] CLI-05: `supabase/tests/phase50_clients_import.sql`, `phase50_clients_import_concurrency.sh`, `lib/imports/clients/review.test.ts`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/clients.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
