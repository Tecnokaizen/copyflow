Sin tareas de migración: el change no tiene migración ni toca Stripe. Cada commit referencia el ID de requisito. N2 ratificado e implementación autorizada por Ruben (bloque M-B, 02/12/2026), sujeta a revisión arquitectónica y CI verde; sin migraciones, RPC, cambios en `work-sheet-rules.ts` ni de infraestructura.

## 1. Preparación (FIN-05 a FIN-08)

- [x] 1.1 Reverificar contra `main` antes de tocar código: estado de la PR #160 (ficheros `app/api/orders/[id]/receipt/route.ts` y `lib/orders/labels.ts`), PR abiertas que toquen `lib/print/` o `docs/sdd-baseline/evidence/orders-finance.md`, y que `FIN-05`…`FIN-08` sigan libres (#215 propone FIN-05…FIN-07 con otro contenido). Verificación: nota en la PR de implementación con el orden de integración fijado por el arquitecto

## 2. Módulo de importes, modelo y carga (FIN-05 a FIN-08)

- [x] 2.1 Crear `lib/print/receipt-amounts.ts` con `loadReceiptAmounts` y `validateReceiptAmounts` sobre la respuesta cruda de `order_collection_v1` (reglas de design.md §2: presencia obligatoria de las tres propiedades con `Object.hasOwn`, distinción entre ausente, `null` e inválido, céntimos enteros con `BigInt`). No modificar `work-sheet-rules.ts` ni `work-sheet-queries.ts`. Verificación: `npx tsx --test lib/print/receipt-amounts.test.ts` en verde
- [x] 2.2 En `lib/print/types.ts` (solo el tipo del resguardo) y `lib/print/receipt.ts`, `CustomerReceiptModel` con `amounts` de dos filas y `balance { label: "FALTA POR PAGAR", value, note }`, con la nota construida con el mismo `printedAt` de la cabecera. Verificación: `npx tsx --test lib/print/receipt.test.ts`
- [x] 2.3 En `lib/print/load-receipt.ts`, usar `loadReceiptAmounts` y devolver el estado `amounts_unavailable` cuando la validación falla; en `app/api/orders/[id]/receipt/route.ts`, 503 con la página HTML de design.md §8 y sus cabeceras. Verificación: `npx tsx --test lib/print/receipt-http.test.ts`

## 3. PDF (FIN-06)

- [x] 3.1 En `lib/print/receipt-pdf/render.tsx`, bloque destacado (borde en color de marca, rótulo 9 pt negrita, importe 16 pt negrita, nota 7,5 pt, `wrap={false}`) tras las filas de importe. Verificación: `npx tsx --test lib/print/receipt-pdf/render.test.ts`
- [x] 3.2 Actualizar `lib/print/receipt-pdf/fixture.ts` con importes del caso SUR4 sin datos personales reales. Verificación: las pruebas del grupo 4 lo usan

## 4. Pruebas (una por escenario)

FIN-05
- [x] 4.1 «Caso SUR4»: `receipt.test.ts` y `render.test.ts`, importes `643.72`/`540.87`/`102.85` → texto extraído con «643,72 €», «540,87 €» y «102,85 €»
- [x] 4.2 «Cobro registrado después de la primera impresión»: `receipt-http.test.ts`, dos peticiones con respuestas distintas de `order_collection_v1` producen PDF distintos y ambas llevan `Cache-Control: private, no-store`
- [x] 4.3 «Cobro anulado»: BD ya cubierta por la aserción «void restores pending» de `supabase/tests/phase45_commercial_operations.sql` (se cita en la matriz, sin cambiarla); en `receipt-amounts.test.ts`, una respuesta con un cobro anulado en `payments` usa `paid_amount`/`pending_amount` y no suma la lista
- [x] 4.4 «Importes con miles»: `receipt.test.ts` y `render.test.ts`, total `1234.56` sin cobros → texto con `1.234,56 €` dos veces y `0,00 €`

FIN-06
- [x] 4.5 «Saldo una sola vez»: `render.test.ts`, «FALTA POR PAGAR» y el saldo aparecen una vez en el texto extraído y no aparecen «Pendiente de cobro» ni «Falta por abonar»
- [x] 4.6 «Fecha y hora de vigencia»: `receipt.test.ts` con reloj inyectado y zona horaria no UTC, la nota contiene la misma fecha y hora que `printedAt` de la cabecera
- [x] 4.7 «Pagado del todo»: `receipt.test.ts`, `pending_amount = 0.00` → bloque con «0,00 €»
- [x] 4.8 «Sin total»: `receipt.test.ts`, total nulo → total y bloque con «Sin definir»
- [x] 4.9 «Rótulos estándar»: `receipt.test.ts` con `customLabels: false`, las filas dicen «Total del pedido» y «Entregado a cuenta» y el bloque «FALTA POR PAGAR»; logo, color de marca y pie se conservan (`render.test.ts`)
- [x] 4.10 «Rótulos personalizados»: `receipt.test.ts` con `customLabels: true`, las filas dicen «Total pedido» y «A cuenta», ningún rótulo estándar aparece y el bloque sigue diciendo «FALTA POR PAGAR»; la prueba compara contra `orderLabels({ custom: true })` y comprueba que difiere de `orderLabels({ custom: false })` en las dos filas
- [x] 4.11 «Hoja de trabajo intacta»: `lib/print/work-sheet.test.ts` sin modificar sigue en verde y `git diff` no contiene `work-sheet-rules.ts` ni `work-sheet-queries.ts` (ver 5.3)

FIN-07
- [x] 4.12 «Lectura de importes fallida»: `receipt-http.test.ts`, error de la RPC → 503 sin cuerpo PDF
- [x] 4.13 «Página de reintento»: `receipt-http.test.ts`, el 503 tiene `Content-Type: text/html`, `Cache-Control: private, no-store`, cuerpo con el mensaje y el enlace de reintento, sin `<script>` ni recursos externos y sin datos del pedido
- [x] 4.14 «Pedido de otro tenant»: `receipt-http.test.ts`, pedido ajeno o inexistente → 404 y `order_collection_v1` no se llama

FIN-08
- [x] 4.15 «Respuesta sin éxito»: `receipt-amounts.test.ts`, `ok: false`, `ok` ausente y objeto no válido (`null`, array, texto) → `unavailable`; `receipt-http.test.ts` comprueba el 503
- [x] 4.16 «Falta total_amount»: `receipt-amounts.test.ts` (objeto sin la propiedad, distinto del objeto con `total_amount: null`) → `unavailable`; `receipt-http.test.ts` comprueba el 503 y que no se imprime «Sin definir»
- [x] 4.17 «Falta paid_amount»: `receipt-amounts.test.ts` (propiedad ausente) → `unavailable`; `receipt-http.test.ts` comprueba el 503 y que no se imprime «0,00 €»
- [x] 4.18 «Falta pending_amount»: `receipt-amounts.test.ts` (propiedad ausente, con total definido y con total nulo) → `unavailable`; `receipt-http.test.ts` comprueba el 503
- [x] 4.19 «Total nulo legítimo»: `receipt-amounts.test.ts` y `receipt.test.ts`, las tres propiedades presentes con `total_amount` y `pending_amount` nulos y `paid_amount` `0.00` → `ok` y PDF con «Sin definir» en total y saldo
- [x] 4.20 «Saldo con total nulo»: `receipt-amounts.test.ts`, `total_amount` nulo y `pending_amount` `10.00` → `unavailable`
- [x] 4.21 «Cobrado nulo»: `receipt-amounts.test.ts`, `paid_amount` nulo → `unavailable`
- [x] 4.22 «Importe malformado»: `receipt-amounts.test.ts`, importes con forma inválida (`"12,3"`, `12.3`, `"abc"`, `""`, `"-1.00"`) en cada uno de los tres campos → `unavailable`, nunca `null` ni «Sin definir»
- [x] 4.23 «Saldo negativo»: `receipt-amounts.test.ts` y `receipt-http.test.ts`, `pending_amount` negativo (incluido cobrado mayor que el total con resta coherente) → 503 sin cuerpo PDF
- [x] 4.24 «Importes incoherentes»: `receipt-amounts.test.ts` y `receipt-http.test.ts`, `pending_amount` distinto de total − cobrado en céntimos enteros (incluidas diferencias de un céntimo) → 503 sin cuerpo PDF

## 5. Verificación y cierre

- [x] 5.1 `npx tsx --test`, `npm run lint`, `npm run build` y `npm run spec:validate` en verde en la PR de implementación. Evidencia: CI verde sobre `e054d32` (App, Database, Specs, Backup recovery, validate) y Vercel verde
- [x] 5.2 Staging: comprobar con la RPC real que `order_collection_v1` devuelve siempre las tres propiedades (con y sin total), generar el resguardo de un pedido sintético con total, cobro parcial, cobro anulado y pago completo; abrir el PDF e imprimirlo en A4 (vista previa del navegador) sin cortes; forzar el 503 y comprobar que la página HTML se muestra; adjuntar capturas a la PR. Evidencia (03/12/2026): RPC real de Staging sobre 139 pedidos del tenant `e2e` (tres propiedades siempre presentes; sin cobros, parcial, con 2 cobros anulados y total nulo; el validador los acepta y rechaza un saldo alterado); E2E de `main` en verde contra el build de `e054d32` con el alias de Staging reasignado (run 47150796672, alias restaurado); revisión visual A4 con el PDF renderizado (corrección `7f0e3b9`). **No ejecutado en un despliegue**: abrir el resguardo con sesión y forzar el 503 (el E2E de `main` no incluye el resguardo); se cubren con `receipt-http.test.ts` y se comprueban en Production tras el despliegue. Sin pedido pagado del todo en Staging: cubierto por la prueba 4.7
- [x] 5.3 Comprobar el alcance del diff: la lista de ficheros de la PR de implementación coincide con la de proposal.md («Ámbito de ficheros») y no incluye `work-sheet-rules.ts`, `work-sheet-queries.ts`, `labels.ts`, `order-header.tsx`, `app/api/orders/route.ts` ni `open-questions.md`. Verificación: `git diff --name-only origin/main` revisado en la PR
- [x] 5.4 Comprobar que la hoja de trabajo `/orders/[id]/print` y la ficha siguen mostrando sus tres filas de importe sin cambios (`lib/print/work-sheet.test.ts` y revisión visual en Staging)
- [x] 5.5 Actualizar `docs/sdd-baseline/evidence/orders-finance.md` con FIN-05…FIN-08 (aprobación N2, implementación, verificación y columna de disponibilidad por entorno)

## Workflow follow-up

- Archivar el change en la misma PR que el código, con `tasks.md` completo y la matriz actualizada; revisar el `Purpose` de `orders-finance`.
- Comunicar a SUR4, tras el despliegue, que el resguardo se reimprime al registrar un cobro para entregar el saldo vigente (práctica operativa, fuera del software).
