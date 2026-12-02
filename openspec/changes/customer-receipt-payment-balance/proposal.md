## Why

SUR4 comunicó que en el resguardo del pedido SUR4-0217 hubo que corregir el pendiente a mano: total 643,72 €, abonado 540,87 €, pendiente 102,85 €. La auditoría (solo lectura, 02/12/2026) muestra que no hay fallo de datos ni de cálculo: el total se fijó al crear el pedido, el cobro se registró el 16/11 y `order_collection_v1` devuelve 102,85. El resguardo entregado en la recepción mostraba «Pendiente de cobro 643,72 €» y nada lo distingue de uno actualizado, con el saldo como una fila más de tres. Además, si los importes no se pueden leer el PDF sale igualmente con «—».

## What Changes

- El resguardo muestra de forma destacada **FALTA POR PAGAR** con el importe pendiente, junto a total y entregado a cuenta, sin repetir el saldo en otro sitio.
- El resguardo indica la fecha y hora a las que se calcularon los importes («Importes a …»), de modo que una copia antigua se distingue de una actualizada; al reimprimir se recalcula.
- Con el pedido completamente abonado se muestra 0,00 €.
- Si los importes no se pueden leer o son incoherentes, la ruta responde 503 y no entrega un PDF con «—».
- Se reutiliza la fuente de verdad existente (`order_collection_v1`, suma de cobros no anulados con precisión `numeric(20,2)`); `amountFacts` queda intacta.
- Sin migración, sin RLS, sin Stripe ni facturación de suscripciones.
- Fuera de alcance: cambiar la lógica de cobros, descuentos o devoluciones, y generar otros documentos.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `orders-finance`: se añaden `FIN-05` a `FIN-07`.

## Impact

- Prioridad P1 · nivel **N2** (dirección de producto: cambia un documento entregado al cliente final) · clase de merge **M-B** propuesta, sin tocar billing ni esquema. Esta PR es solo diseño (M-A); la implementación exige autorización de dirección de producto.
- Requisitos afectados: FIN-05, FIN-06, FIN-07 (nuevos, `ADDED`).
- Criterios de aceptación verificables: (1) caso SUR4 → «FALTA POR PAGAR 102,85 €» con total 643,72 € y a cuenta 540,87 €; (2) pedido abonado → 0,00 €; (3) un cobro registrado después se refleja al reimprimir; (4) un cobro anulado no cuenta; (5) el PDF lleva la hora de cálculo; (6) con `order_collection_v1` caído la ruta devuelve 503 sin PDF; (7) con `order_custom_labels` el rótulo de saldo sigue siendo «FALTA POR PAGAR» y total y a cuenta conservan los suyos.
- Decisiones N2 pendientes: (a) rótulo fijo «FALTA POR PAGAR» para todos los tenants, también con etiquetas personalizadas; (b) 503 en lugar de un PDF con «—»; (c) confirmar con SUR4 si corrigen el resguardo de la recepción o una reimpresión.
- Rollback: revertir la PR; el resguardo se genera en cada petición y no se almacena.
- Solapes: `lib/print/*` y `app/api/orders/[id]/receipt/route.ts`; la PR #160 (borrador) toca esa ruta y `lib/orders/labels.ts`, este change no toca `labels.ts`. Sin solape con #204–#211.
