## Context

Observado sobre `main` `8bd38ca` (10/12/2026), que es también el despliegue de Production (auditoría SDD-049):

- **Editor.** `RichTextEditor` (`components/rich-text/rich-text-editor.tsx`) solo registra `ParagraphAlign` (`components/rich-text/text-style-extensions.ts`) y muestra los menús de tamaño, color y alineación cuando recibe `textStyles` (pedidos, #146). Normaliza el valor con `normalizeRichText(value, { textStyles })`. El pie (`components/settings/organization-settings.tsx`) no pasa `textStyles`.
- **Vocabulario.** `lib/rich-text/text-styles.ts` define `TEXT_ALIGNS` (centrada, derecha, justificada; izquierda es la ausencia del token) y el atributo `data-text-align` en `<p>`. `lib/rich-text/html.ts` tiene dos juegos de opciones de saneado: básico (`SANITIZE_OPTIONS`) y con estilos (`STYLED_SANITIZE_OPTIONS`, que admite `span` con tamaño y color y `p` con `paragraphStyleAttributes`). `RichTextOptions` solo tiene `textStyles`.
- **Guardado.** `PATCH /api/settings/organization` valida con `parseQuoteFooter` (`lib/tenant/branding.ts`), que normaliza con `normalizeRichText(legacy)` sin opciones (elimina `data-text-align`), aplica 400 caracteres y 4 líneas con `richTextLineStats` y lo guarda en `tenant_settings.branding.quote_footer` (`mergeBranding`). `quoteFooterFromBranding` vuelve a pasar por `parseQuoteFooter` al leerlo, también desde `seller_snapshot.branding` de una versión.
- **Render.** `footerPrintedLines` (`lib/quotes/pdf/footer.ts`) parte cada línea con `richTextLines(footer, { preserveSpaces: true })` (`lib/rich-text/lines.ts`, que vuelve a normalizar sin opciones) y `wrapFooterLine`. `quoteFooterLines` (`lib/quotes/pdf/render.tsx`) mide con las fuentes de react-pdf y lo usan `renderQuotePdf` y `renderCustomerReceiptPdf` (`lib/print/receipt-pdf/render.tsx`); ambos dibujan cada línea en un `Text` de ancho `FOOTER_BOX_WIDTH`, alineado a la izquierda.
- **Snapshot.** Al preparar una versión, el pie queda congelado en `seller_snapshot.branding` (QUO-04); el resguardo (FIN-05…08) se genera en cada petición con `quoteFooterFromBranding` de `tenant_settings`.

## Goals / Non-Goals

**Goals:** centrar párrafos del pie y conservar el centrado en edición, saneado, almacenamiento y render del PDF de presupuesto y del resguardo; izquierda como valor por defecto; pies existentes intactos; límites intactos; resto de editores intactos.

**Non-Goals:**
- Alineación derecha o justificada, tamaños o colores en el pie.
- Mostrar el pie en la hoja HTML del presupuesto (no lo muestra hoy).
- Cambiar los editores de pedidos o de presupuestos, o su saneado.
- Regenerar PDF ya emitidos o cambiar snapshots existentes.
- Cambiar los límites del pie o el ajuste de líneas.
- Variantes por tenant.

## Decisions

1. **Lista cerrada de alineaciones del pie.** `QUOTE_FOOTER_ALIGNS = ["center"] as const` en `lib/rich-text/text-styles.ts`, junto a `TEXT_ALIGNS`. Izquierda sigue siendo la ausencia del token. Capa: aplicación (vocabulario compartido por editor, saneado y render).
2. **Opción de saneado solo de alineación.** `RichTextOptions` gana `paragraphAligns?: readonly TextAlign[]`. Con ella, `sanitizeRichText`/`normalizeRichText` usan el vocabulario básico y además admiten `data-text-align` en `<p>` **solo** si el valor está exactamente en la lista; `span`, tamaños, colores, `style`, `class` y cualquier otro atributo siguen descartándose. Con `textStyles: true` el comportamiento actual no cambia (pedidos). Sin opciones, tampoco (resto de campos). Capa: `lib/rich-text/html.ts`. *Alternativa descartada:* activar `textStyles` en el pie: traería tamaños, colores, derecha y justificado.
3. **Guardado del pie.** `parseQuoteFooter` normaliza con `{ paragraphAligns: QUOTE_FOOTER_ALIGNS }`. `richTextLineStats` cuenta igual, porque solo mira el texto. `quoteFooterFromBranding` hereda la regla, así que el centrado se lee igual desde `tenant_settings` y desde `seller_snapshot`. La ruta `PATCH /api/settings/organization` no cambia: el servidor sigue siendo la autoridad del saneado. Capa: `lib/tenant/branding.ts`.
4. **Editor con alineación granular.** `RichTextEditor` gana la prop `paragraphAligns?: readonly TextAlign[]`, independiente de `textStyles`: si se pasa (y `textStyles` no), registra `ParagraphAlign` y muestra solo el menú de alineación con «Izquierda» más las alineaciones de la lista; la normalización interna usa la misma opción. El control de alineación se extrae a `alignControl` (lo usan igual los editores con `textStyles`), y `alignMenuOptions` y `toolbarButtons` se exportan para las pruebas. `organization-settings.tsx` la pasa con `QUOTE_FOOTER_ALIGNS`. Los editores que usan `textStyles` o ninguna opción no cambian (prueba de regresión del toolbar). Capa: UI.
5. **Alineación por línea.** `lib/rich-text/lines.ts` gana `richTextAlignedLines(value, { preserveSpaces, paragraphAligns })`, que devuelve `{ align: "left" | "center", runs }[]`: cada línea toma la alineación del `<p>` que la contiene (en listas, la del párrafo del elemento). `richTextLines` y `richTextLineStats` no cambian de firma ni de resultado. Capa: aplicación.
6. **Ajuste sin cambios.** `footerPrintedAlignedLines` (nueva, `lib/quotes/pdf/footer.ts`) usa `richTextAlignedLines` con `QUOTE_FOOTER_ALIGNS` y devuelve `{ align, runs }[]`; `wrapFooterLine` se aplica igual que hoy y las líneas resultantes de partir un párrafo heredan su alineación. `footerPrintedLines` conserva su firma y resultado (las mismas líneas sin la alineación). Se mide con el mismo `FOOTER_WRAP_WIDTH`, así que el número de líneas y la altura del pie no cambian. Capa: `lib/quotes/pdf/footer.ts`.
7. **Render en los dos PDF.** `quoteFooterAlignedLines` (nueva, `lib/quotes/pdf/render.tsx`) devuelve las líneas medidas con su alineación y `footerLineStyle` el estilo de cada una; `renderQuotePdf` y `renderCustomerReceiptPdf` dibujan cada `Text` con `textAlign: "center"` cuando procede, con el mismo ancho `FOOTER_BOX_WIDTH`. `quoteFooterLines` conserva su firma. Nada más cambia en esos renderizadores (cabecera, partidas, importes, «FALTA POR PAGAR», nota, numeración). Capa: `lib/quotes/pdf/render.tsx`, `lib/print/receipt-pdf/render.tsx`.
8. **Snapshot y resguardo.** No hay código nuevo para esto: el snapshot ya congela el pie guardado al preparar (las versiones antiguas no tienen token y siguen a la izquierda), y el resguardo ya lee el pie actual en cada petición. Las pruebas lo dejan fijado (escenarios de QUO-09 y FIN-06).

## Seguridad, rendimiento y compatibilidad

- **Seguridad.** El saneado amplía su lista solo con un valor exacto (`center`) de un atributo de datos en `<p>`; nunca CSS en línea. Pruebas de seguridad: `style`, `class`, `onclick`, valores con comillas o espacios, mayúsculas (`CENTER`), `right`, `justify`, `span` con tamaño o color y `data-text-align` en etiquetas distintas de `<p>` se descartan. Rol de edición sin cambios, con dos capas que se prueban: `requireOrganizationEditor` en la ruta (`canManageOrganizationIdentity`: owner y admin; manager, staff y viewer → 403) y la política RLS `tenant_settings_update_owner_admin` en la BD (CAT-06). Volver a izquierda elimina el atributo, porque la izquierda es la ausencia del token.
- **Rendimiento.** Ninguno apreciable.
- **Compatibilidad.** Los pies sin token se pintan como hoy (byte a byte en las pruebas de PDF de pie sin centrar). Un valor con centrado leído por código antiguo (rollback) pierde el centrado, no el texto.

## Migration Plan

Sin migración. Despliegue normal. **Rollback:** revertir la PR; los pies centrados vuelven a pintarse a la izquierda porque el saneado anterior ignora el token; los PDF de presupuesto emitidos mientras tanto conservan el centrado.

## Risks / Trade-offs

- [Ampliar el saneado abre una vía de inyección] → Lista cerrada de un valor, solo en `<p>`, como atributo de datos; batería de pruebas de seguridad (decisión «Seguridad»).
- [Regresión en los editores de pedidos, que comparten componente] → La opción nueva es independiente de `textStyles`; prueba de regresión del toolbar y del saneado con `textStyles`.
- [El resguardo cambia de aspecto en cuanto el tenant centra el pie] → Decisión del arquitecto (SDD-049): el resguardo hereda la configuración actual; escenarios de FIN-06.
- [Solape con el bloque A en `lib/quotes/pdf/render.tsx`] → Zonas distintas del fichero. Orden fijado: A primero; este change se rebasa sobre `main` con A integrado y repite las pruebas completas de PDF y resguardo.
