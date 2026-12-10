Sin tareas de migración: el change no tiene migración, no toca RLS, RPC ni Stripe. Cada commit referencia el ID de requisito. **No empezar el grupo 2 sin la autorización de Ruben** (ratificación N2 del cambio visible en documentos del cliente y bloque M-B); la especificación tiene GO técnico del arquitecto (resolución SDD-049, 10/12/2026).

## 1. Preparación (QUO-07, QUO-08)

- [ ] 1.1 Reverificar contra `main` antes de tocar código: que QUO-07 y QUO-08 siguen libres, PR abiertas que toquen `lib/print/`, `components/print/`, `lib/quotes/pdf/render.tsx` o `docs/sdd-baseline/evidence/quotes.md` (en particular #160 y `add-quote-footer-center-alignment`), y el estado de las PR con la API de GitHub. Verificación: nota en la PR con el orden de integración fijado por el arquitecto
- [ ] 1.2 Registrar en la PR la autorización de Ruben (enlace o commit), antes del primer commit de runtime. Verificación: enlace en `proposal.md` § Impact

## 2. Hoja impresa (QUO-07, QUO-08)

- [ ] 2.1 En `lib/print/load-quote.ts`, sustituir la lectura de `quotes` por una única consulta embebida con `QUOTE_PRINT_SELECT` (presupuesto, versión actual por `quotes_current_version_fk`, partidas y recuento por `quote_items_version_fk`), filtrada por `id` y `tenant_id` de sesión, con el cliente de la sesión; comprobación de integridad (recuento y posiciones 1..n, design.md §2b) y estado `unavailable` si falla la lectura, el mapeo o la integridad (design.md §10). Sin RPC, migraciones ni cambios de RLS. Verificación: `npx tsx --test lib/print/quote-print.test.ts`
- [ ] 2.2 En `lib/print/types.ts` y `lib/print/quote-document.ts`, `QuotePrintModel` con versión (número, estado y aviso de borrador), cabecera obtenida con `editorValues` (design.md §3), partidas formateadas y totales de la versión con los formateadores de `lib/quotes/pdf/model.ts` (design.md §5 y §6). Verificación: `npx tsx --test lib/print/quote-print.test.ts lib/print/documents.test.ts`
- [ ] 2.3 En `components/print/quote-print-document.tsx` y `components/print/print.css`, tabla de partidas con un `tbody` por partida, separador al final del `tbody`, cabecera repetida y `break-inside: avoid` solo en la fila del concepto (design.md §7). Verificación: pruebas del grupo 4 y revisión de impresión A4 (tarea 5.2)
- [ ] 2.4 En `app/quotes/[id]/print/page.tsx`, estado `unavailable`: aviso mínimo con «Reintentar», sin `PrintFrame`, `PrintToolbar`, `QuotePrintDocument` ni `window.print()`, y título genérico en `generateMetadata` (design.md §10). Verificación: tarea 4.9
- [ ] 2.5 Prueba SQL de concurrencia y volumen `supabase/tests/phaseNN_quote_print_read_consistency.sh` (número libre al implementar; 79 y 80 reservados) e inclusión en el job Database de `release-gate.yml` (design.md § Pruebas de consistencia y volumen). Verificación: job Database en verde con las líneas de la prueba en el log

## 3. PDF oficial (QUO-08)

- [ ] 3.1 En `lib/quotes/pdf/render.tsx`, quitar el borde de `s.row` y dibujar el divisor explícito después de la descripción o de la fila (design.md §8), sin tocar cabecera, totales, pie ni numeración. Verificación: `npx tsx --test lib/quotes/pdf/pdf.test.ts lib/quotes/pdf/footer.test.ts lib/print/receipt-pdf/render.test.ts`

## 4. Pruebas (una por escenario)

QUO-07
- [ ] 4.1 «Borrador guardado»: `quote-print.test.ts`, versión `draft` con dos partidas desordenadas en la respuesta → el modelo las devuelve por `position`, con importes, y con «Borrador · versión N» y el aviso de borrador
- [ ] 4.2 «Versión preparada»: `quote-print.test.ts`, versión `prepared` con `client_snapshot` distinto de la fila `quotes` y de la ficha del cliente → cabecera, cliente, partidas y totales de la versión; sin aviso de borrador
- [ ] 4.3 «Revisión en borrador sobre una versión enviada»: `quote-print.test.ts`, la fila embebida por `quotes_current_version_fk` es la versión 2 (`draft`) y existe una versión 1 `sent` → el select usa `quotes_current_version_fk` y no lista versiones (aserción sobre los argumentos del doble de Supabase), y el modelo no contiene partidas de la versión 1
- [ ] 4.4 «Totales del servidor»: `quote-print.test.ts`, totales `1020.66`/`214.34`/`1235.00` con desglose de IVA 21 → texto `1.020,66`, `214,34` y `1.235,00` sin recalcular (las partidas del doble suman otra cifra a propósito y el total impreso sigue siendo el almacenado)
- [ ] 4.5 «Borrador sin partidas»: `quote-print.test.ts`, versión sin partidas → «Sin partidas» y totales de la versión
- [ ] 4.6 «Presupuesto de otro tenant»: `quote-print.test.ts`, presupuesto no encontrado para el tenant de la sesión (la consulta embebida no devuelve fila) → `not_found` y no se hace ninguna otra lectura de versiones, partidas, archivos ni ajustes; `documents.test.ts` mantiene la aserción de `requireQuotesAccess` y del filtro por `tenant_id`
- [ ] 4.7 «Guardado simultáneo del borrador»: `quote-print.test.ts`, el cargador hace una única petición a `quotes` con el select embebido y ninguna a `quote_versions` ni a `quote_items`; prueba SQL de la tarea 2.5: un escritor alterna con `save_quote_draft_v1` dos estados completos (contacto, partidas y totales distintos) mientras un lector, como miembro autenticado, ejecuta en bucle una sola sentencia equivalente a la consulta embebida; cada lectura es íntegramente del estado A o del B (al menos 200 lecturas sin mezcla)
- [ ] 4.8 «Versión con 500 partidas»: `quote-print.test.ts`, 500 partidas con recuento 500 → modelo con 500 partidas en orden; 499 partidas con recuento 500, posiciones con un hueco y posiciones repetidas → `unavailable`; prueba SQL de la tarea 2.5: una versión guardada con 500 partidas conserva 500 filas con posiciones 1..500 y los totales enrollados; Staging con PostgREST real en la tarea 5.2
- [ ] 4.9 «Lectura de partidas fallida»: `quote-print.test.ts`, error de PostgREST y partida que no supera `mapQuoteItem` → `unavailable`; render de la página con ese estado: sin la tabla, sin datos del presupuesto, del cliente ni del tenant, sin `PrintToolbar` ni botón o enlace de impresión, sin `window.print`, con el enlace «Reintentar» a la misma dirección y con el título genérico «Presupuesto»
- [ ] 4.10 «PDF oficial independiente»: `quote-print.test.ts`, el cargador no llama a `quote_pdf_source_v1`, `reserve_quote_pdf_v1` ni `finish_quote_pdf_v1`, ni a R2; aserción de fuente sobre `lib/print/load-quote.ts`

QUO-08
- [ ] 4.11 «Partida con descripción en el PDF»: `pdf.test.ts` con `pdf-inspect`, la coordenada vertical del divisor de la primera partida queda por debajo de la última línea de su descripción y por encima del concepto de la segunda
- [ ] 4.12 «Partida con descripción en la hoja impresa»: render de `QuotePrintDocument` en prueba, la descripción está dentro del `tbody` de su partida y el separador es el borde de ese `tbody`
- [ ] 4.13 «Partida sin descripción»: `pdf.test.ts` y render de la hoja, el divisor sigue inmediatamente a la fila
- [ ] 4.14 «Descripción que continúa en otra página»: `pdf.test.ts`, una partida con descripción larga al final de página → todo el texto aparece en el texto extraído y el divisor está en la página donde acaba la descripción; la prueba existente de 160 partidas sigue en verde
- [ ] 4.15 «PDF ya emitido»: `pdf.test.ts`, la prueba existente de reproducción («replays the same document without another PUT or activity») sigue en verde y `git diff` no contiene `lib/quotes/pdf/server.ts` ni `lib/quotes/pdf/generate.ts`

## 5. Verificación y cierre

- [ ] 5.1 `npm run spec:validate`, `npm run spec:drift` y comprobación semántica explícita requisito → código → prueba, registradas en la PR
- [ ] 5.2 Staging, tenant sintético de pruebas (nunca DEMO como tenant de trabajo): imprimir en A4 la hoja de un borrador, de una versión preparada y de una revisión sobre una versión enviada, con muchas partidas y descripciones largas; cargar con el PostgREST real la hoja de una versión de 500 partidas y comprobar que llegan las 500 y que el recuento embebido `(count)` está disponible (si no lo está, aplicar la alternativa de design.md §2b y registrarlo en la PR); generar el PDF de una versión nueva y comprobar el separador; abrir un PDF emitido antes del despliegue y comprobar que es el mismo fichero
- [ ] 5.3 Actualizar `docs/sdd-baseline/evidence/quotes.md` con QUO-07 y QUO-08 (aprobación, implementación, verificación y columna de disponibilidad, sin marcar como desplegado lo que no esté comprobado)
