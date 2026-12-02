## Context

Observado sobre `main` `ab63db2` (02/12/2026):

- **Cadena actual.** `GET /api/orders/[id]/receipt` (`requireCurrentAccess`, tenant de sesión) → `loadCustomerReceipt` (`lib/print/load-receipt.ts`) → `loadCollectionAmounts` (`lib/print/work-sheet-queries.ts`) llama a `order_collection_v1` → `collectionAmounts` y `amountFacts` (`lib/print/work-sheet-rules.ts`) → `customerReceiptModel` (`lib/print/receipt.ts`) → `renderCustomerReceiptPdf` (`lib/print/receipt-pdf/render.tsx`). PDF generado en cada petición, nunca guardado, `Cache-Control: private, no-store`. La cabecera ya imprime «Impreso:» con fecha y hora (`formatPrintTimestamp(printedAt, timeZone)`, zona del tenant).
- **Fuente de verdad.** `order_collection_snapshot` (última definición en `20261016091000_order_payment_methods_receipts_expand.sql`) suma `order_payments.amount` con `voided_at is null` en `numeric(20,2)` y devuelve `total_amount`, `paid_amount` y `pending_amount = total − pagado` como texto `0.00` (`order_money_text`). Con total nulo, `pending_amount` es nulo. `tg_orders_total_amount_guard` y `record_order_payment` garantizan cobrado ≤ total (FIN-01). Los descuentos de línea ya están dentro de `total_amount` cuando `total_mode = 'items'`; las devoluciones se registran anulando cobros; los sobrepagos están prohibidos.
- **Presentación.** `amountFacts` produce tres filas iguales (9 pt, valor en negrita): `Total del pedido` / `Entregado a cuenta` / `Pendiente de cobro`, o `Total pedido` / `A cuenta` / `Falta por abonar` con `order_custom_labels`. La misma función la usa la hoja de trabajo interna (`lib/print/order-document.ts`).
- **Fallos silenciosos.** Si `order_collection_v1` falla, `loadCollectionAmounts` devuelve `null` y el resguardo sale con «—» en los tres importes y HTTP 200. `collectionAmounts` convierte cualquier valor que no cumpla `/^\d+\.\d{2}$/` en `null` mediante `money()`: un saldo negativo o malformado se imprimiría como «Sin definir» sin avisar. Es la causa de que la validación del resguardo no pueda reutilizar esa función.
- **Fallo de render ya existente.** Si falla `renderCustomerReceiptPdf`, la ruta responde 503 JSON. Este change no lo modifica.
- **Caso SUR4 (Production, solo lectura, 02/12/2026).** SUR4-0217: `total_mode = 'manual'`, total 643,72 fijado al crear (05/11, un único `order.total_changed`); un cobro de 540,87 registrado el 16/11 (`paid_at` y `created_at` del mismo día), sin anulaciones. El cálculo da 102,85. Conclusión: **ni actualización de datos ni cálculo**; el problema es de **presentación y de vigencia** del documento entregado en la recepción. SUR4 no tiene override de `order_custom_labels` (no se comprobó la feature efectiva por plan), coherente con que su resguardo diga «Pendiente de cobro».

## Goals / Non-Goals

**Goals:** saldo inequívoco y destacado para el cliente; vigencia del documento visible (fecha y hora); que cualquier reimpresión refleje los cobros registrados; que nunca se entregue un resguardo con importes vacíos, malformados o incoherentes.

**Non-Goals:**
- Reimpresión automática o envío del resguardo al registrar un cobro.
- Registrar las impresiones en la actividad del pedido.
- Cambiar la ficha, la hoja de trabajo (`amountFacts`), el presupuesto o `labels.ts`.
- Modificar el código compartido `collectionAmounts` / `loadCollectionAmounts`.
- Cambiar la respuesta 503 JSON ya existente por fallo de render.
- Emitir facturas (FIN-04); tocar Stripe o la facturación de GESTCOPY.
- Versionado, QR o numeración del resguardo; mostrar detalle de cobros o métodos.
- Una opción por tenant para el rótulo del saldo.

## Decisions

1. **Reutilizar `order_collection_v1` sin cambios** como fuente única: la misma que la ficha (`OrderCollection`) y la hoja de trabajo. La aplicación no suma, resta ni redondea importes para mostrarlos. *Alternativa descartada:* calcular en TypeScript: duplicaría la regla y abriría diferencias de redondeo. Capa: BD.
2. **Módulo nuevo `lib/print/receipt-amounts.ts`.** Contiene `loadReceiptAmounts(supabase, orderId)` (llama a `order_collection_v1`) y `validateReceiptAmounts(raw)`, que trabaja sobre la **respuesta cruda** antes de cualquier normalización y devuelve `{ status: "ok", total, paid, pending }` (cadenas `0.00`; `total` y `pending` nulos a la vez cuando no hay total) o `{ status: "unavailable", reason }`. Distingue tres situaciones para cada campo económico (`total_amount`, `paid_amount`, `pending_amount`): **ausente** (la propiedad no existe en el objeto, comprobado con `Object.hasOwn`), **`null`** (propiedad presente con valor nulo) e **inválido** (presente pero no cumple la forma). Reglas (FIN-08):
   - La respuesta debe ser un objeto con `ok === true`; error de RPC, `ok` distinto de `true` o forma inesperada → `unavailable`.
   - **Las tres propiedades deben existir.** Una propiedad ausente es siempre `unavailable` (`field_missing:<nombre>`), nunca se trata como `null`: así un cambio de contrato de la RPC no se convierte en «Sin definir» ni en «0,00 €».
   - `paid_amount` no puede ser `null` y debe cumplir `^\d+\.\d{2}$`. `total_amount` es `null` o cumple esa forma. `pending_amount` es `null` o cumple esa forma. Cualquier otro valor (texto raro, número, negativo, cadena vacía) → `unavailable`, no `null`.
   - `total_amount` nulo exige `pending_amount` nulo (→ «Sin definir» en total y saldo, caso legítimo de pedido sin total). Un saldo no nulo con total nulo es incoherente → `unavailable`.
   - Con total definido, `pending_amount` es obligatorio y no nulo, y `pending = total − paid` comparado en céntimos enteros (`BigInt`, como `parseInitialFinance`) y no negativo; un saldo negativo es `unavailable` aunque encaje con la resta (cobrado > total).
   - `lib/print/work-sheet-rules.ts` y `work-sheet-queries.ts` no se importan para esto ni se modifican; el resguardo deja de depender de `loadCollectionAmounts`. Capa: aplicación.
3. **Modelo del resguardo con saldo propio.** `CustomerReceiptModel` (`lib/print/types.ts`, solo el tipo del resguardo) pasa a tener `amounts` (Total y A cuenta, con los rótulos de `orderLabels`) y `balance: { label: "FALTA POR PAGAR", value, note }`, construidos en `lib/print/receipt.ts` a partir del resultado validado. Capa: aplicación.
4. **Rótulo fijo `FALTA POR PAGAR` para todos los tenants.** Es lo que pide el requisito y es un documento para el cliente final; los rótulos de Total y A cuenta siguen el juego de rótulos del tenant (decisión 9). Al ser visible para clientes finales, la decisión es **N2**: el arquitecto es favorable y queda pendiente de ratificación de Ruben. *Alternativa descartada:* `labels.due` en mayúsculas («PENDIENTE DE COBRO» / «FALTA POR ABONAR»), porque «cobro» es el punto de vista de la tienda.
5. **Nota de vigencia con fecha y hora.** `note = "Importes a fecha de impresión: " + printedAt`, donde `printedAt` es **el mismo valor ya formateado** que usa la cabecera («Impreso:»), con `formatPrintTimestamp` en la zona horaria del tenant. Una única fuente evita que cabecera y nota discrepen. El reloj es el parámetro `now` de `loadCustomerReceipt`, inyectable en las pruebas.
6. **Bloque destacado en el PDF.** En la columna derecha, tras las dos filas de importe: recuadro con borde de 1,5 pt en el color de marca del tenant, rótulo en 9 pt negrita y mayúsculas, importe en 16 pt negrita alineado a la derecha, y la nota en 7,5 pt en color atenuado. El texto se mantiene en el color de cuerpo (`#25333e`) para conservar contraste aunque el color de marca sea claro y para que imprima en blanco y negro. `wrap={false}` para que no se parta entre páginas. Capa: `render.tsx`.
7. **Valores.** Total: `formatOrderMoney(total)` o «Sin definir». A cuenta: `formatOrderMoney(paid)` («0,00 €» sin cobros). Saldo: `formatOrderMoney(pending)` (que ya da «0,00 €» con `0.00`) o «Sin definir» si no hay total.
8. **503 con página HTML (FIN-07).** `loadCustomerReceipt` devuelve un estado nuevo `amounts_unavailable` cuando la validación del punto 2 falla; la ruta lo traduce en `503` con `Content-Type: text/html; charset=utf-8`, `Cache-Control: private, no-store`, `Retry-After: 5` y `X-Content-Type-Options: nosniff`. Cuerpo: una página estática mínima (`<h1>` + frase «No se pudieron leer los importes del pedido. Puedes reintentar.» + enlace «Reintentar» a la misma URL), **sin scripts, sin recursos externos, sin datos del pedido ni del tenant y sin estilos en línea**: la política CSP del despliegue no está confirmada y así no depende de ella. El 404 (pedido ajeno o inexistente) se decide antes de leer importes y no cambia. Se descarta el JSON porque el resguardo se abre en una pestaña del navegador, donde un JSON no se entiende.
9. **Rótulos de Total y A cuenta: juego del tenant, no texto libre.** `lib/orders/labels.ts` no guarda rótulos por tenant: con la feature `order_custom_labels` el tenant usa el juego fijo `CUSTOM_LABELS` («Total pedido», «A cuenta») y sin ella `STANDARD_LABELS` («Total del pedido», «Entregado a cuenta»). El resguardo conserva exactamente esa regla (`orderLabels({ custom })`); solo el saldo cambia a un rótulo fijo. Las pruebas se escriben con ambos juegos y comprueban que el juego personalizado difiere del estándar en las dos filas y que ningún rótulo estándar aparece cuando está activa la feature (FIN-06). Si en el futuro hubiera rótulos libres por tenant, sería otro change sobre `labels.ts` y su almacenamiento.

## Seguridad, rendimiento y compatibilidad

- **Seguridad.** Sin cambios de guardas ni de tenant: sigue `requireCurrentAccess` y el tenant de sesión; `order_collection_v1` comprueba `is_tenant_member`. El select cerrado `CUSTOMER_RECEIPT_SELECT` no cambia. El resguardo sigue sin mostrar detalle de cobros, métodos ni justificantes. La página 503 no refleja ninguna entrada de la petición.
- **Rendimiento.** Misma RPC que hoy (una llamada); un recuadro más en el PDF.
- **Compatibilidad.** URL, método, permisos, nombre de fichero y cabeceras de la respuesta 200 iguales. Cambia: (a) el diseño del bloque de importes; (b) 503 HTML en lugar de 200 con «—» cuando falla la lectura de importes. Ningún cliente automático consume el PDF. Sin migración.

## Migration Plan

Sin migración. Despliegue normal. **Rollback:** revertir la PR; vuelve el modelo de tres filas. No hay datos ni documentos almacenados que migrar.

## Risks / Trade-offs

- [Un 503 impide entregar el resguardo si la RPC falla] → Es preferible a entregar un documento económico vacío; la página invita a reintentar y la ficha sigue disponible. Parte de la decisión N2 pendiente de Ruben.
- [La validación estricta puede rechazar una respuesta que hoy se imprime] → Solo rechaza formas que la BD no produce (`order_collection_snapshot` devuelve siempre las tres propiedades en texto `numeric(20,2)` o nulo); la comprobación contra la RPC real en Staging (tarea 5.2) lo confirma antes de integrar.
- [La operativa de SUR4 puede seguir entregando el resguardo de la recepción sin reimprimirlo] → La nota de vigencia con hora y el bloque lo hacen evidente; reimprimir al cobrar es una práctica operativa que se comunica a SUR4, no un requisito de software.
- [El color de marca puede no imprimirse en B/N] → Solo es el borde; el texto mantiene contraste.
- [Solape real con la PR borrador #160 en `app/api/orders/[id]/receipt/route.ts`] → Reverificación en la tarea 1.1; el orden lo fija el arquitecto.
- [Causa no confirmada con la tienda] → La evidencia de datos apunta a vigencia; confirmar con Tamara si corrigen el resguardo de recepción o una reimpresión (decisión pendiente en el informe).
