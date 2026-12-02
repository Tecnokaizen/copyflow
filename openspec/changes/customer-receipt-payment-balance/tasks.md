## 1. Cálculo y modelo

- [ ] 1.1 `lib/print/work-sheet-rules.ts`: `receiptAmountBlock` (función nueva; `amountFacts` sin cambios) con total, a cuenta, saldo y `emphasis`; 0,00 € distinto de ausente
- [ ] 1.2 `lib/print/types.ts` y `lib/print/receipt.ts`: el modelo del resguardo lleva el bloque de importes y la hora de cálculo
- [ ] 1.3 `lib/print/load-receipt.ts`: devolver `unavailable` si `order_collection_v1` falla o los importes son incoherentes (cobrado > total definido o saldo negativo)
- [ ] 1.4 `app/api/orders/[id]/receipt/route.ts`: 503 reintentable en `unavailable`, sin PDF

## 2. Presentación

- [ ] 2.1 `lib/print/receipt-pdf/render.tsx`: FALTA POR PAGAR destacado y una sola vez; línea «Importes a …» en la zona horaria del tenant
- [ ] 2.2 `lib/print/receipt-pdf/fixture.ts`: fixture del caso SUR4 (643,72 / 540,87 / 102,85) y de pedido abonado

## 3. Pruebas (una por escenario)

- [ ] 3.1 Prueba unitaria: 643,72 − 540,87 muestra «FALTA POR PAGAR 102,85 €» con total y a cuenta (FIN-05)
- [ ] 3.2 Prueba unitaria: pedido abonado muestra 0,00 € (FIN-05)
- [ ] 3.3 Prueba con `order_collection_v1` simulado: un cobro anulado no cuenta (FIN-05)
- [ ] 3.4 Prueba con `order_custom_labels` activo: saldo «FALTA POR PAGAR», total y a cuenta con rótulos personalizados (FIN-05)
- [ ] 3.5 Prueba de dos impresiones con un cobro intermedio: la segunda refleja el cobro y una hora posterior (FIN-06)
- [ ] 3.6 Prueba: la hora de cálculo sale en la zona horaria del tenant (FIN-06)
- [ ] 3.7 Prueba de la ruta: lectura caída → 503 sin PDF (FIN-07)
- [ ] 3.8 Prueba de la ruta: cobrado mayor que el total → 503 sin PDF (FIN-07)
- [ ] 3.9 Prueba: total sin definir muestra «Sin definir» y no muestra FALTA POR PAGAR (FIN-07)
- [ ] 3.10 Prueba de regresión: la hoja de trabajo sigue usando `amountFacts` sin cambios
- [ ] 3.11 Generar el PDF del fixture, abrirlo y comprobar texto, jerarquía visual y que el saldo aparece una sola vez

## 4. Cierre

- [ ] 4.1 Actualizar `docs/sdd-baseline/evidence/orders-finance.md` (FIN-05…07, disponibilidad por entorno) y registrar OQ-40
- [ ] 4.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
- [ ] 4.3 Tras el despliegue, comunicar a SUR4 que reimprima el resguardo al cobrar
