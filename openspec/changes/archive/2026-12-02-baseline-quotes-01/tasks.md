## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] QUO-01: `lib/quotes/access.test.ts`, `supabase/tests/phase34_quotes_operational_access.sql`
- [x] QUO-02: `lib/quotes/creation.test.ts`, `supabase/tests/phase44_quote_creation.sql`, `phase44_quote_creation_concurrency.sh`, `phase44_quote_client_recovery.sql`
- [x] QUO-03: `lib/quotes/commercial.test.ts`, `supabase/tests/phase40_quote_commercial.sql`, `phase40_quote_commercial_concurrency.sh`
- [x] QUO-04: `supabase/tests/phase41_quote_pdf.sql`, `phase41_quote_pdf_concurrency.sh`, `phase35_quote_files.sql`
- [x] QUO-05: `lib/quotes/transitions.test.ts`, `supabase/tests/phase42_quote_transitions.sql`, `phase42_quote_transitions_concurrency.sh`
- [x] QUO-06: `lib/quotes/conversion-http.test.ts`, `supabase/tests/phase43_quote_conversion.sql`, `phase43_quote_conversion_concurrency.sh`, `phase49_quote_conversion_notes.sql`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/quotes.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
