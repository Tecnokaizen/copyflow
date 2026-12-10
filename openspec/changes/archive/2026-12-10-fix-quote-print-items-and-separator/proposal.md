## Why

El botón «Imprimir presupuesto» abre la hoja HTML `/quotes/[id]/print`, que no lleva partidas ni totales: el cargador `loadQuotePrint` nunca lee `quote_items`. La hoja nació en #53 (01/10/2026), antes de los presupuestos comerciales con partidas (#56, 06/10/2026), y nunca se adaptó. Además, en el PDF oficial la línea separadora de cada partida queda entre la fila del concepto y su descripción, así que la descripción parece de la partida siguiente. Auditoría SDD-049 (10/12/2026), aceptada por el arquitecto.

## What Changes

- La hoja impresa del presupuesto (`/quotes/[id]/print`) se mantiene como documento HTML independiente del PDF comercial y pasa a imprimir la **versión actual guardada** (`quotes.current_version_id`), también si es borrador:
  - cabecera de esa versión (título, descripción, condiciones, fechas, moneda y datos del cliente con la misma regla que el editor: los guardados del presupuesto en borrador y los congelados en la versión preparada o enviada);
  - todas sus partidas en orden de `position` (concepto, unidad, cantidad, precio unitario, descuento, IVA, importe y descripción);
  - subtotal, desglose de IVA, IVA total y total **almacenados en la versión** (QUO-03), sin recalcular nada en la aplicación;
  - identificación visible de borrador («Borrador · versión N») y de la versión preparada o enviada.
- Nada se mezcla entre versiones ni entre guardados: la cabecera comercial del borrador (en `quotes`), la versión, sus partidas y sus totales salen de **una única consulta embebida** por las relaciones existentes (`quotes_current_version_fk`, `quote_items_version_fk`), con control de integridad del número de partidas. Si la lectura falla o está incompleta, la página muestra un error recuperable (HTTP 200) sin ningún documento parcial ni controles de impresión.
- El separador de cada partida pasa a ir **después de la descripción completa**, en la hoja HTML y en el PDF oficial.
- QUO-04 se respeta: los PDF ya emitidos no se regeneran ni cambian (`preparePdfDocument` ya devuelve el fichero almacenado cuando `pdf_file_id` existe). La corrección del separador solo se verá en los PDF de versiones nuevas o revisiones.
- Sin migración, sin cambios de RLS, sin RPC nuevas, sin personalización por tenant y sin anticipar presupuestos multicantidad.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `quotes`: se añaden QUO-07 (partidas en la hoja impresa) y QUO-08 (separación de partidas en la hoja impresa y en el PDF oficial).

## Impact

- Prioridad **P1** · nivel **N1** técnico (arquitecto, GO de especificación en la resolución SDD-049) con **ratificación N2 de Ruben**, porque cambia documentos que puede recibir el cliente final (PDF oficial y hoja impresa) · clase de merge **M-B**: runtime de bajo riesgo, sin migración y fuera de los dominios reservados. **Autorización registrada:** Ruben (propietario) concedió la ratificación N2 y la autorización M-B de este change en la «Orden de ejecución — SDD-050» del 10/12/2026 (registro en SDD-051 del Project). La autorización cubre implementación y verificación; **no** cubre el merge a `main` ni la promoción a Production, que requieren autorización expresa aparte.
- Requisitos: QUO-07 y QUO-08 (`ADDED`). Se apoyan sin cambios QUO-01 (acceso), QUO-03 (totales del servidor) y QUO-04 (PDF oficial inmutable).
- Ámbito de ficheros de la implementación (cualquier otro fichero en el diff es motivo de revisión):
  - Modificados: `app/quotes/[id]/print/page.tsx` (estado `unavailable`), `lib/print/load-quote.ts`, `lib/print/quote-document.ts`, `lib/print/types.ts` (solo `QuotePrintModel` y tipos nuevos de partidas), `components/print/quote-print-document.tsx`, `components/print/print.css`, `lib/quotes/pdf/render.tsx` (solo la fila de partida y sus estilos), `lib/print/documents.test.ts`, `lib/quotes/pdf/pdf.test.ts`, `lib/quotes/pdf/pdf-inspect.ts` (nuevo `drawnRules` para leer los separadores dibujados), `lib/print/quote-load.test.ts` (arnés adaptado a la lectura única) y la matriz `docs/sdd-baseline/evidence/quotes.md`.
  - Nuevos: `lib/print/quote-print.test.ts` (modelo, carga, integridad y estado de error de la hoja), `lib/print/quote-print-fixture.ts` (filas de prueba y arnés del cargador, solo pruebas), una prueba SQL de concurrencia y volumen `supabase/tests/phase81_quote_print_read_consistency.sh`, su inclusión en `.github/workflows/release-gate.yml` (job Database) y, si se decide en la implementación, una función pura compartida para la cabecera del documento en `lib/quotes/editor.ts` (ver design.md §3).
  - **No se tocan:** migraciones, políticas, RPC (`quote_pdf_source_v1`, `prepare_quote_v1`…), `lib/quotes/pdf/model.ts` salvo importar sus formateadores, `lib/quotes/pdf/server.ts`, `lib/quotes/pdf/generate.ts`, `lib/quotes/pdf/footer.ts`, el editor comercial ni las rutas `app/api/quotes/**`.
- Solapes (campo «Solapes» de la PR):
  - `add-quote-footer-center-alignment` (bloque B): ambos añaden requisitos a `quotes` (QUO-07/08 aquí, QUO-09 allí) y ambos tocan `lib/quotes/pdf/render.tsx` en zonas distintas (partidas aquí, pie allí). **Orden de integración fijado (resolución SDD-050): A primero, B después**; B se rebasa sobre `main` con A integrado y repite las pruebas completas de PDF y resguardo.
  - PR borrador #160 («no fusionar», fuera del flujo) toca `lib/print/*` del resguardo; sin ficheros comunes con este change según la auditoría. Se reverifica en la tarea 1.1.
  - #212 y #218: sin ficheros ni IDs comunes.
  - `.github/workflows/release-gate.yml`: la implementación añade una prueba SQL al job Database; nueve PR abiertas (#90, #179, #180, #207, #208, #212, #216, #217, #218) también lo modifican (comprobado el 10/12/2026 sobre sus refs de merge). Conflicto previsible y trivial (líneas de la lista de pruebas); se resuelve al rebasar.
- Rollback: revertir la PR. La hoja vuelve a no mostrar partidas y los PDF generados después del cambio conservan el separador nuevo (son inmutables por QUO-04); no hay datos que deshacer.

## Criterios de aceptación

1. La hoja nunca mezcla cabecera, partidas y totales de guardados distintos, incluido un guardado simultáneo; una versión de 500 partidas se imprime completa y una lectura incompleta se trata como fallida, sin documento parcial ni controles de impresión.
2. La hoja impresa de un presupuesto cuyo borrador guardado tiene partidas muestra todas las partidas en orden, con descripción, importes y totales iguales a los del editor, y dice «Borrador · versión N».
3. La hoja de una versión preparada o enviada muestra exactamente los datos de esa versión (cabecera, cliente congelado, partidas y totales) y no la marca como borrador.
4. Con una versión enviada y una revisión en borrador, la hoja solo muestra la revisión; ninguna partida de la versión enviada.
5. Los totales impresos coinciden carácter a carácter con los almacenados en la versión (formato `1.234,56`).
6. En la hoja y en los PDF nuevos, cada descripción queda por encima del separador de su propia partida; una descripción larga que pasa de página no pierde texto.
7. Un PDF oficial ya generado se sirve sin cambios (mismo fichero almacenado).
8. Un presupuesto de otro tenant sigue respondiendo no encontrado; viewer y tenants sin la feature `quotes` siguen sin acceso (QUO-01).
9. La hoja se imprime en A4 con muchas partidas sin cortar filas por la mitad.
10. `npm run spec:validate`, `npm run spec:drift` y la comprobación semántica código ↔ spec registradas en la PR.
