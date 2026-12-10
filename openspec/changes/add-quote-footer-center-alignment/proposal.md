## Why

El editor del pie de presupuestos (Ajustes → Organización) no permite centrar el texto, aunque el editor enriquecido compartido ya sabe alinear párrafos desde #146 (29/10/2026). Esa opción solo se activa con `textStyles`, que además trae tamaños y colores, y el pie no la usa. Aunque se activara, el centrado se perdería: `parseQuoteFooter` lo elimina al guardar, `richTextLines` no lo transmite y los PDF dibujan todas las líneas a la izquierda. Auditoría SDD-049 (10/12/2026), aceptada por el arquitecto.

## What Changes

- El pie de presupuestos admite **solo dos alineaciones de párrafo: izquierda (predeterminada) y centrada**. Sin tamaños, colores, derecha ni justificado.
- El centrado se conserva en toda la cadena:
  - **Edición:** el editor del pie muestra un menú de alineación con «Izquierda» y «Centrada», sin tocar los demás editores.
  - **Saneado y almacenamiento:** el pie admite únicamente `data-text-align="center"` en `<p>`; cualquier otro valor o atributo se descarta. La ausencia del token es «izquierda», así que los pies existentes no cambian.
  - **Render:** cada línea impresa toma la alineación de su párrafo, también las líneas en que se parte un párrafo largo, en el PDF oficial del presupuesto y en el resguardo del cliente.
- **Presupuestos:** el pie se congela en `seller_snapshot` al preparar la versión; las versiones ya preparadas conservan su pie (QUO-04).
- **Resguardo del cliente (FIN-06):** se genera en cada petición con el pie actual del tenant; hereda el centrado en cuanto se guarda.
- Los límites del pie (400 caracteres y 4 líneas, `QUOTE_FOOTER_MAX_CHARS` y `QUOTE_FOOTER_MAX_LINES`) no cambian, y la alineación no altera el recuento ni el ajuste de líneas.
- Sin migración, sin cambios de RLS, sin RPC nuevas y sin variantes por tenant.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `quotes`: se añade QUO-09 (alineación del pie de presupuestos).
- `orders-finance`: FIN-06 se modifica solo para añadir escenarios de regresión del pie en el resguardo; el texto del requisito no cambia.

## Impact

- Prioridad **P2** · nivel **N1** técnico (arquitecto, GO de especificación en la resolución SDD-049) con **ratificación N2 de Ruben**, porque cambia documentos que recibe el cliente final (PDF del presupuesto y resguardo) · clase de merge **M-B**: runtime de bajo riesgo, sin migración y fuera de los dominios reservados. **Autorización registrada:** Ruben (propietario) concedió la ratificación N2 y la autorización M-B de este change en la «Orden de ejecución — SDD-050» del 10/12/2026 (registro en SDD-051 del Project). La autorización cubre implementación y verificación; **no** cubre el merge a `main` ni la promoción a Production, que requieren autorización expresa aparte.
- Requisitos: QUO-09 (`ADDED`), FIN-06 (`MODIFIED`, solo escenarios añadidos). Se apoyan sin cambios CAT-06 (ajustes de organización por rol) y QUO-04.
- Ámbito de ficheros de la implementación (cualquier otro fichero en el diff es motivo de revisión):
  - Modificados: `lib/rich-text/text-styles.ts` (lista de alineaciones del pie), `lib/rich-text/html.ts` (opción de saneado solo de alineación), `lib/rich-text/lines.ts` (alineación por línea), `components/rich-text/rich-text-editor.tsx` (opción granular de alineación), `components/settings/organization-settings.tsx` (activarla en el pie), `lib/tenant/branding.ts` (`parseQuoteFooter`), `lib/quotes/pdf/footer.ts`, `lib/quotes/pdf/render.tsx` (solo el pie), `lib/print/receipt-pdf/render.tsx` (solo el pie), sus pruebas (`footer.test.ts`, `pdf.test.ts`, `receipt-pdf/render.test.ts`, `receipt-pdf/receipt-route.test.ts`; las de saneado, líneas, guardado y editor se agrupan en el fichero nuevo), `.github/workflows/release-gate.yml` (solo para incluir la prueba SQL nueva) y las matrices `docs/sdd-baseline/evidence/quotes.md` y `orders-finance.md`.
  - Nuevos: `lib/tenant/quote-footer-align.test.ts` (saneado, guardado, líneas, editor y prueba de ruta de `PATCH /api/settings/organization` por rol con el `requireOrganizationEditor` real) y `supabase/tests/phase82_quote_footer_settings_access.sql`.
  - **No se tocan:** `app/api/settings/organization/route.ts` (ya usa `parseQuoteFooter` y `requireOrganizationEditor`), los editores de pedidos y de presupuestos (`create-order-form.tsx`, `order-notes.tsx`, `order-production.tsx`, `order-quick-actions.tsx`, `quote-commercial-editor.tsx`), `components/rich-text/text-style-extensions.ts`, `lib/print/receipt.ts`, `lib/print/receipt-amounts.ts`, `lib/print/load-receipt.ts`, migraciones, RPC y políticas.
- Solapes (campo «Solapes» de la PR):
  - `fix-quote-print-items-and-separator` (bloque A): ambos añaden requisitos a `quotes` (QUO-07/08 allí, QUO-09 aquí) y ambos tocan `lib/quotes/pdf/render.tsx` en zonas distintas (partidas allí, pie aquí). **Orden de integración fijado (resolución SDD-050): A primero, B después.** Este change se rebasa sobre `main` con A integrado y repite las pruebas completas de PDF y resguardo antes de pedir merge.
  - Resguardo del cliente (FIN-05…FIN-08, desplegado): este change toca el render de su pie; no toca importes, rótulos ni la ruta.
  - PR borrador #160 («no fusionar», fuera del flujo): toca la ruta del resguardo y `labels.ts`; sin ficheros comunes. Se reverifica en la tarea 1.1.
  - `.github/workflows/release-gate.yml`: la implementación añade una prueba SQL al job Database; nueve PR abiertas (#90, #179, #180, #207, #208, #212, #216, #217, #218) también lo modifican (comprobado el 10/12/2026 sobre sus refs de merge). Conflicto previsible y trivial (líneas de la lista de pruebas); se resuelve al rebasar.
- Rollback: revertir la PR. Los pies guardados con centrado vuelven a pintarse a la izquierda (el token se ignora); los PDF de presupuesto generados mientras estuvo desplegado lo conservan, porque son inmutables. No hay datos que migrar.

## Criterios de aceptación

1. Un owner o admin centra un párrafo del pie, guarda y, al volver, lo ve centrado; si lo devuelve a la izquierda, el atributo desaparece del valor guardado. El servidor rechaza la misma petición de manager y staff (ruta y RLS) y no guarda nada.
2. El menú de alineación del pie solo ofrece «Izquierda» y «Centrada»; no aparecen tamaño ni color.
3. Un PDF de un presupuesto preparado después del cambio pinta centradas todas las líneas del párrafo centrado, incluidas las partidas por ajuste, con el mismo número de líneas y páginas.
4. Una versión preparada antes conserva su pie.
5. El resguardo de cualquier pedido muestra el pie actual, centrado donde corresponda, sin cambios en importes, «FALTA POR PAGAR», nota de vigencia ni paginación.
6. Ninguna petición puede guardar en el pie derecha, justificado, tamaños, colores, estilos, clases ni atributos de evento.
7. Los editores de instrucciones y notas de pedido y la descripción del presupuesto no cambian.
8. `npm run spec:validate`, `npm run spec:drift` y la comprobación semántica código ↔ spec registradas en la PR.
