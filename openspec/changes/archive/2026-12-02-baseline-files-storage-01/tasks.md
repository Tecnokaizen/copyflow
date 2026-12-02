## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] FIL-01: `lib/files/capability.test.ts`, `supabase/tests/phase17_order_files.sql`
- [x] FIL-02: `lib/files/files.test.ts`
- [x] FIL-03: `lib/files/files.test.ts`, `supabase/tests/phase22_tenant_file_limits.sql`
- [x] FIL-04: `supabase/tests/phase22_tenant_file_limits.sql`, `phase22_storage_quota_concurrency.sh`
- [x] FIL-05: `lib/files/storage-deletion.test.ts`, `supabase/tests/phase46_files_storage_deletion.sql`, `phase46_files_storage_deletion_concurrency.sh`
- [x] FIL-06: `lib/files/cleanup.test.ts`, `ci/release-gate/api-route-guards.test.ts`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/files-storage.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
