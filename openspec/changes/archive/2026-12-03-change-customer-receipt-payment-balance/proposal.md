## Why

SUR4 corrige a mano el importe pendiente del resguardo. La auditoría (solo lectura, Production, 02/12/2026) muestra que datos y cálculo son correctos en el pedido comunicado: SUR4-0217 tiene total 643,72, un único cobro de 540,87 sin anular y `order_collection_v1` devuelve 102,85. Pero el cobro se registró el 16/11, once días después del alta (05/11): el resguardo entregado en la recepción decía «Pendiente de cobro 643,72 €» y nada en el documento lo distingue de uno actualizado. El saldo es además una fila más de tres, del mismo tamaño, con un rótulo pensado para la tienda, y si la lectura de importes falla el PDF sale igualmente con «—».

## What Changes

- El resguardo muestra Total, Entregado a cuenta y un bloque destacado **FALTA POR PAGAR** con el saldo, una sola vez (la fila «Pendiente de cobro»/«Falta por abonar» desaparece del resguardo, no de la ficha ni de la hoja de trabajo).
- Debajo del bloque, la nota «Importes a fecha de impresión: DD/MM/AAAA HH:MM», con la misma fecha y hora que la cabecera «Impreso:» (misma fuente, zona horaria del tenant), para que un resguardo antiguo se reconozca como tal.
- Pedido totalmente abonado: «0,00 €». Total sin definir: «Sin definir» en total y saldo, como hoy.
- Si los importes no se pueden leer o la respuesta cruda de `order_collection_v1` es malformada o incoherente, la ruta responde 503 con una página HTML mínima de reintento en lugar de un PDF con «—» (**cambio de comportamiento visible**). La validación exige las tres propiedades (`total_amount`, `paid_amount`, `pending_amount`) y distingue propiedad ausente, `null` legítimo e importe inválido.
- Fuente de verdad única: `order_collection_v1` / `order_collection_snapshot` (`numeric(20,2)` en la BD); la aplicación no recalcula ni redondea importes. La validación de la respuesta cruda vive en un módulo nuevo y propio del resguardo (`lib/print/receipt-amounts.ts`); el código compartido con la ficha y la hoja de trabajo no se toca.
- Sin migración, sin campos nuevos, sin cambios de RLS, Stripe ni facturación de GESTCOPY. Mismo documento para todos los tenants: nada específico de SUR4.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `orders-finance`: se añaden FIN-05 a FIN-08 (saldo en el resguardo del cliente y fiabilidad de los importes). La capacidad ya es dueña del «recibo» según `docs/sdd-baseline/capabilities.md`.

## Impact

- Prioridad **P1** · nivel **N2** (comportamiento visible a clientes finales: rótulo y diseño del resguardo, y 503 en lugar de PDF con importes vacíos) · clase de merge **M-B**: runtime sin migración, sin tocar billing, Stripe, derechos efectivos, autenticación, tenancy ni RLS; bloque de trabajo autorizado por Ruben.
- **N2 ratificado por Ruben el 02/12/2026:** rótulo «FALTA POR PAGAR» en todos los tenants y página HTML 503 cuando no pueda generarse un resguardo económicamente fiable. Implementación autorizada como bloque M-B, sujeta a revisión arquitectónica y CI. Ratificación original: decisión de Ruben del 02/12/2026 registrada por primera vez en el commit [`187a408`](https://github.com/Tecnokaizen/copyflow/commit/187a408697b0fa6b75510a3955b3d7c5c903490c) de esta rama (antes de implementar) y resumida en SDD-038 §1 del Project. Se mantienen los dos juegos de rótulos de `orderLabels`; sin migraciones, RPC, cambios en `work-sheet-rules.ts` ni cambios de infraestructura (cualquier necesidad de ese tipo se escala al arquitecto).
- Requisitos: FIN-05, FIN-06, FIN-07, FIN-08 (`ADDED`). FIN-01 (cobrado ≤ total) se apoya sin cambios.
- Ámbito de ficheros de la implementación (cualquier otro fichero en el diff es motivo de revisión; ver tarea 4.2):
  - Nuevos: `lib/print/receipt-amounts.ts` y `lib/print/receipt-amounts.test.ts`.
  - Modificados: `lib/print/types.ts` (solo el tipo del resguardo), `lib/print/receipt.ts`, `lib/print/load-receipt.ts`, `lib/print/receipt-pdf/render.tsx`, `lib/print/receipt-pdf/fixture.ts`, `app/api/orders/[id]/receipt/route.ts`, `lib/print/receipt.test.ts`, `lib/print/receipt-http.test.ts`, `lib/print/receipt-pdf/render.test.ts` y la matriz `docs/sdd-baseline/evidence/orders-finance.md`.
  - Añadidos en la implementación (necesarios, declarados en la PR): `lib/print/receipt-http-assertions.ts` y `lib/print/receipt-pdf/receipt-route.test.ts` (la prueba de ruta con el cargador y el PDF reales debe vivir en el directorio ESM del renderizador), y `lib/print/work-sheet.test.ts` (una única aserción que comparaba las tres filas antiguas del resguardo con la hoja de trabajo; ahora compara las dos filas y el saldo).
  - **No se tocan:** `lib/print/work-sheet-rules.ts` (`amountFacts`, `collectionAmounts`), `lib/print/work-sheet-queries.ts` (`loadCollectionAmounts`), `lib/orders/labels.ts`, `components/orders/order-header.tsx`, `app/api/orders/route.ts`, `docs/sdd-baseline/open-questions.md`.
- Formatos: el resguardo solo existe como PDF (`GET /api/orders/[id]/receipt`, `private, no-store`); «imprimir» es imprimir ese PDF desde el visor. Se verifica el PDF y su impresión en A4.
- Solapes (campo «Solapes» de la PR):
  - PR borrador #160 («no fusionar»): toca `app/api/orders/[id]/receipt/route.ts` y `lib/orders/labels.ts`. Solape real en la ruta; este change no toca `labels.ts`. La tarea 1.1 lo reverifica antes de implementar y el orden de integración lo fija el arquitecto.
  - `add-order-unarchive-and-balance-guard` (carril C) usa la misma definición de saldo (total − cobros no anulados) en el archivado: sin ficheros comunes, misma regla.
  - Con el buscador (`add-global-order-search`): sin ficheros ni IDs comunes (capacidades `orders-finance` y `orders-core`).
- Rollback: revertir la PR; vuelve el resguardo anterior. No hay datos que deshacer.

## Criterios de aceptación

1. Resguardo de SUR4-0217 generado hoy: Total 643,72 €, Entregado a cuenta 540,87 €, FALTA POR PAGAR 102,85 €; el saldo aparece una sola vez.
2. La nota bajo el bloque muestra la fecha y la hora de impresión, iguales a las de la cabecera.
3. Registrar un cobro y volver a abrir el resguardo refleja el nuevo saldo sin recargar caché ni regenerar nada a mano.
4. Un cobro anulado no cuenta; un pedido pagado del todo muestra 0,00 €; sin total, «Sin definir».
5. Si `order_collection_v1` falla, falta cualquiera de sus tres campos de importe o devuelve importes malformados, negativos o incoherentes, la respuesta es 503 con una página HTML legible y reintentable, y no se genera PDF; un total nulo legítimo imprime «Sin definir».
6. Logo, color de marca, pie configurado, el juego de rótulos del tenant para Total y A cuenta (estándar o, con `order_custom_labels`, «Total pedido» y «A cuenta») y numeración de páginas se mantienen.
7. El PDF se imprime en A4 sin cortes; el texto extraído contiene «FALTA POR PAGAR» y el importe con formato `1.234,56 €`.
8. La hoja de trabajo y la ficha del pedido siguen mostrando sus tres filas de importe sin cambios.
