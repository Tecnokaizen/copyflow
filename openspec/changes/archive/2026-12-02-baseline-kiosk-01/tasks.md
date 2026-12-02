## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] KIO-01: `lib/kiosk/unavailable-response.test.ts`, `supabase/tests/phase12_kiosk_public_orders.sql`
- [x] KIO-02: `lib/kiosk/payload.test.ts`, `lib/kiosk/supabase-gateway.test.ts`, `supabase/tests/phase12_kiosk_public_orders.sql`
- [x] KIO-03: `lib/kiosk/trusted-request.test.ts`, `lib/kiosk/http.test.ts`
- [x] KIO-04: `supabase/tests/phase12_kiosk_public_orders.sql`, `phase12_kiosk_concurrency.sh`
- [x] KIO-05: `lib/kiosk/payload.test.ts`, `lib/kiosk/form-state.test.ts`
- [x] KIO-06: `supabase/tests/phase12_kiosk_public_orders.sql`, `phase12_kiosk_concurrency.sh`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/kiosk.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
