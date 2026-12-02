Sin tareas de migración: el change no tiene migración ni toca Stripe. Cada commit referencia el ID de requisito. Este change es documental hasta que Ruben ratifique el nivel N2 y autorice un bloque de implementación; las tareas siguientes no se ejecutan antes.

## 1. Preparación (FIN-05, FIN-06, FIN-07)

- [ ] 1.1 Reverificar contra `main` antes de tocar código: estado de la PR #160 (ficheros `app/api/orders/[id]/receipt/route.ts` y `lib/orders/labels.ts`), PR abiertas que toquen `lib/print/` o `docs/sdd-baseline/evidence/orders-finance.md`, y que `FIN-05`…`FIN-07` sigan libres. Verificación: nota en la PR de implementación con el orden de integración fijado por el arquitecto

## 2. Módulo de importes, modelo y carga (FIN-05, FIN-06, FIN-07)

- [ ] 2.1 Crear `lib/print/receipt-amounts.ts` con `loadReceiptAmounts` y `validateReceiptAmounts` sobre la respuesta cruda de `order_collection_v1` (reglas de design.md §2, céntimos enteros con `BigInt`). No modificar `work-sheet-rules.ts` ni `work-sheet-queries.ts`. Verificación: `npx tsx --test lib/print/receipt-amounts.test.ts` en verde
- [ ] 2.2 En `lib/print/types.ts` (solo el tipo del resguardo) y `lib/print/receipt.ts`, `CustomerReceiptModel` con `amounts` de dos filas y `balance { label: "FALTA POR PAGAR", value, note }`, con la nota construida con el mismo `printedAt` de la cabecera. Verificación: `npx tsx --test lib/print/receipt.test.ts`
- [ ] 2.3 En `lib/print/load-receipt.ts`, usar `loadReceiptAmounts` y devolver el estado `amounts_unavailable` cuando la validación falla; en `app/api/orders/[id]/receipt/route.ts`, 503 con la página HTML de design.md §8 y sus cabeceras. Verificación: `npx tsx --test lib/print/receipt-http.test.ts`

## 3. PDF (FIN-06)

- [ ] 3.1 En `lib/print/receipt-pdf/render.tsx`, bloque destacado (borde en color de marca, rótulo 9 pt negrita, importe 16 pt negrita, nota 7,5 pt, `wrap={false}`) tras las filas de importe. Verificación: `npx tsx --test lib/print/receipt-pdf/render.test.ts`
- [ ] 3.2 Actualizar `lib/print/receipt-pdf/fixture.ts` con importes del caso SUR4 sin datos personales reales. Verificación: las pruebas del grupo 4 lo usan

## 4. Pruebas (una por escenario)

- [ ] 4.1 FIN-05 «Caso SUR4»: `receipt.test.ts` y `render.test.ts`, importes `643.72`/`540.87`/`102.85` → texto extraído con «643,72 €», «540,87 €» y «102,85 €»
- [ ] 4.2 FIN-05 «Cobro registrado después de la primera impresión»: `receipt-http.test.ts`, dos peticiones con respuestas distintas de `order_collection_v1` producen PDF distintos y ambas llevan `Cache-Control: private, no-store`
- [ ] 4.3 FIN-05 «Cobro anulado»: BD ya cubierta por la aserción «void restores pending» de `supabase/tests/phase45_commercial_operations.sql` (se cita en la matriz, sin cambiarla); en `receipt-amounts.test.ts`, una respuesta con un cobro anulado en `payments` usa `paid_amount`/`pending_amount` y no suma la lista
- [ ] 4.4 FIN-05 «Importes con miles»: `receipt.test.ts` y `render.test.ts`, total `1234.56` sin cobros → texto con `1.234,56 €` dos veces y `0,00 €`
- [ ] 4.5 FIN-06 «Saldo una sola vez»: `render.test.ts`, «FALTA POR PAGAR» y el saldo aparecen una vez en el texto extraído y no aparecen «Pendiente de cobro» ni «Falta por abonar»
- [ ] 4.6 FIN-06 «Fecha y hora de vigencia»: `receipt.test.ts` con reloj inyectado y zona horaria no UTC, la nota contiene la misma fecha y hora que `printedAt` de la cabecera
- [ ] 4.7 FIN-06 «Pagado del todo»: `receipt.test.ts`, `pending_amount = 0.00` → bloque con «0,00 €»
- [ ] 4.8 FIN-06 «Sin total»: `receipt.test.ts`, total nulo → total y bloque con «Sin definir»
- [ ] 4.9 FIN-06 «Rótulos personalizados»: `receipt.test.ts`, con `customLabels` las filas dicen «Total pedido» y «A cuenta» y el bloque sigue diciendo «FALTA POR PAGAR»; logo, color de marca y pie se conservan (`render.test.ts`)
- [ ] 4.10 FIN-06 «Hoja de trabajo intacta»: `lib/print/work-sheet.test.ts` sin modificar sigue en verde y `git diff` no contiene `work-sheet-rules.ts` ni `work-sheet-queries.ts` (ver 5.3)
- [ ] 4.11 FIN-07 «Lectura de importes fallida»: `receipt-http.test.ts`, error de la RPC → 503 sin cuerpo PDF
- [ ] 4.12 FIN-07 «Importes incoherentes»: `receipt-amounts.test.ts` y `receipt-http.test.ts`, `pending_amount` distinto de total − cobrado y saldo negativo → 503 sin cuerpo PDF
- [ ] 4.13 FIN-07 «Importe malformado»: `receipt-amounts.test.ts`, importes con forma inválida (`"12,3"`, `12.3`, `"abc"`, `"-1.00"`) y `ok: false` → `unavailable`, nunca `null` ni «Sin definir»
- [ ] 4.14 FIN-07 «Página de reintento»: `receipt-http.test.ts`, el 503 tiene `Content-Type: text/html`, `Cache-Control: private, no-store`, cuerpo con el mensaje y el enlace de reintento, sin `<script>` ni recursos externos y sin datos del pedido
- [ ] 4.15 FIN-07 «Pedido de otro tenant»: `receipt-http.test.ts`, pedido ajeno o inexistente → 404 y `order_collection_v1` no se llama

## 5. Verificación y cierre

- [ ] 5.1 `npx tsx --test`, `npm run lint`, `npm run build` y `npm run spec:validate` en verde en la PR de implementación
- [ ] 5.2 Staging: generar el resguardo de un pedido sintético con total, cobro parcial, cobro anulado y pago completo; abrir el PDF e imprimirlo en A4 (vista previa del navegador) sin cortes; forzar el 503 y comprobar que la página HTML se muestra; adjuntar capturas a la PR
- [ ] 5.3 Comprobar el alcance del diff: la lista de ficheros de la PR de implementación coincide con la de proposal.md («Ámbito de ficheros») y no incluye `work-sheet-rules.ts`, `work-sheet-queries.ts`, `labels.ts`, `order-header.tsx`, `app/api/orders/route.ts` ni `open-questions.md`. Verificación: `git diff --name-only origin/main` revisado en la PR
- [ ] 5.4 Comprobar que la hoja de trabajo `/orders/[id]/print` y la ficha siguen mostrando sus tres filas de importe sin cambios (`lib/print/work-sheet.test.ts` y revisión visual en Staging)
- [ ] 5.5 Actualizar `docs/sdd-baseline/evidence/orders-finance.md` con FIN-05…FIN-07 (aprobación N2, implementación, verificación y columna de disponibilidad por entorno)

## Workflow follow-up

- Archivar el change en la misma PR que el código, con `tasks.md` completo y la matriz actualizada; revisar el `Purpose` de `orders-finance`.
- Comunicar a SUR4, tras el despliegue, que el resguardo se reimprime al registrar un cobro para entregar el saldo vigente (práctica operativa, fuera del software).
