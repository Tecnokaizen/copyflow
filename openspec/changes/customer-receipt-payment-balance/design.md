## Contexto

Cadena actual: `GET /api/orders/[id]/receipt` → `loadCustomerReceipt` → `loadCollectionAmounts` (`order_collection_v1`, suma de cobros no anulados, `numeric(20,2)`) → `amountFacts` → PDF. Se genera en cada petición con `private, no-store`; solo existe en PDF y no se almacena.

**Diagnóstico del caso SUR4 (Production, solo lectura, 02/12/2026).** SUR4-0217: total 643,72 € fijado al crear el pedido (05/11), un cobro de 540,87 € registrado el 16/11, sin anulaciones; el cálculo devuelve 102,85 €. No hay fallo de actualización ni de cálculo. El resguardo entregado en la recepción mostraba el pendiente de ese momento (643,72 €) y nada lo distingue de uno actualizado; además el saldo es una fila más de tres, del mismo tamaño, con el rótulo «Pendiente de cobro» (por defecto) o «Falta por abonar» (con etiquetas personalizadas). Fallos silenciosos detectados: si `order_collection_v1` falla, `loadCollectionAmounts` devuelve `null` y el PDF sale con «—»; un pendiente negativo se imprimiría como «Sin definir».

## Decisiones

1. **Función nueva, `amountFacts` intacta.** La hoja de trabajo (`work-sheet-rules.ts`) comparte `amountFacts`; no se toca. Se añade `receiptAmountBlock(amounts, labels, calculatedAt, timeZone)` que devuelve total, a cuenta y saldo con un indicador `emphasis`. Capa: aplicación (generación del PDF).
2. **Fuente de verdad única.** Se sigue usando `order_collection_v1`; ni campo redundante ni migración. El saldo se toma de la lectura (`pending`), sin recalcular en TypeScript, para no divergir de la ficha del pedido. Aritmética en céntimos enteros solo para comprobar coherencia (FIN-07), nunca para el importe mostrado.
3. **FALTA POR PAGAR con rótulo fijo (decisión N2).** El saldo del resguardo se rotula siempre «FALTA POR PAGAR»; los rótulos personalizados (`order_custom_labels`) siguen aplicando a total y a cuenta. Razón: es el concepto que el cliente final debe leer, igual para todos los tenants. Alternativa descartada: usar `labels.due` (depende de una función de pago del tenant y es el rótulo que hoy pasa desapercibido).
4. **Destacado sin duplicar.** El saldo se pinta una vez, en el bloque de importes, con mayor tamaño y peso y contorno de la marca del tenant; se retira del bloque de filas iguales. No se añade una segunda mención.
5. **Hora de cálculo (FIN-06).** Línea «Importes a {dd/mm/aaaa hh:mm}» en la zona horaria del tenant (`resolveTimeZone`), tomada del mismo `now` con el que se genera. Es lo que distingue una copia antigua de una actualizada. No se guarda: se genera en cada petición.
6. **503 en vez de «—» (decisión N2).** Si la lectura falla o es incoherente (cobrado mayor que un total definido, o saldo negativo), la ruta responde 503 con mensaje reintentable y sin PDF. `FIN-01` ya garantiza que lo cobrado no supera el total, así que la incoherencia indica un fallo que no debe imprimirse. Con total sin definir no hay saldo: se muestra «Sin definir» y no se imprime FALTA POR PAGAR.
7. **Pedido abonado:** `pending` = 0 se imprime «0,00 €» (hoy `amountFacts` imprime «Sin definir» cuando `pending` es falsy; el bloque nuevo distingue 0 de ausente).

## Seguridad, rendimiento y compatibilidad

- **Seguridad:** sin cambios de permisos: la ruta sigue exigiendo `requireCurrentAccess` y toma el tenant de la sesión; 404 para otro tenant. Sin datos personales nuevos en el PDF.
- **Rendimiento:** sin consultas nuevas (se usan las existentes); el PDF añade una línea.
- **Compatibilidad:** misma ruta, mismo nombre de fichero, mismos controles de caché. Cambia el aspecto del bloque de importes y el 503 en lugar de «—». La hoja de trabajo no cambia.

## Orden de implantación

Una PR de aplicación (sin migración). Se comprueba el PDF con el fixture del caso SUR4 y se archiva una captura en la PR. Después del despliegue, comunicar a SUR4 que **reimpriman el resguardo al cobrar**: el que se entregó en recepción conserva los importes de aquel momento (ahora con la hora de cálculo visible).

## Rollback

Revertir la PR. El resguardo se genera en cada petición: no hay datos que migrar.

## Riesgos y preguntas abiertas

- **N2:** rótulo fijo «FALTA POR PAGAR» para todos los tenants (decisión 3).
- **N2:** 503 en lugar de un PDF con «—» (decisión 6).
- Confirmar con SUR4 si corrigen el resguardo de la recepción o una reimpresión; la evidencia apunta a la vigencia del documento.
- Propuesta OQ-40: resguardo con importes vacíos y saldo negativo mostrado como «Sin definir»; lo resuelve FIN-07.
