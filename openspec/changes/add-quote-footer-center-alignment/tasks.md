Sin tareas de migración: el change no tiene migración, no toca RLS, RPC ni Stripe. Cada commit referencia el ID de requisito. **No empezar el grupo 2 sin la autorización de Ruben** (ratificación N2 del cambio visible en documentos del cliente y bloque M-B); la especificación tiene GO técnico del arquitecto (resolución SDD-049, 10/12/2026).

## 1. Preparación (QUO-09, FIN-06)

- [ ] 1.1 Rebasar sobre `main` con `fix-quote-print-items-and-separator` (bloque A) ya integrado (orden fijado en SDD-050) y reverificar antes de tocar código: que QUO-09 sigue libre, que FIN-06 no ha cambiado (el delta `MODIFIED` copia su texto vigente), PR abiertas que toquen `lib/rich-text/`, `components/rich-text/`, `lib/tenant/branding.ts`, `lib/quotes/pdf/` o `lib/print/receipt-pdf/` (en particular #160 y `fix-quote-print-items-and-separator`), y el estado de las PR con la API de GitHub. Verificación: nota en la PR con el orden de integración fijado por el arquitecto
- [ ] 1.2 Registrar en la PR la autorización de Ruben (enlace o commit), antes del primer commit de runtime. Verificación: enlace en `proposal.md` § Impact

## 2. Vocabulario, saneado y guardado (QUO-09)

- [ ] 2.1 `QUOTE_FOOTER_ALIGNS` en `lib/rich-text/text-styles.ts` y opción `paragraphAligns` en `lib/rich-text/html.ts` (design.md §1 y §2), sin cambiar el resultado con `textStyles` ni sin opciones. Verificación: `npx tsx --test lib/rich-text/html.test.ts lib/rich-text/text-styles.test.ts`
- [ ] 2.2 `parseQuoteFooter` con `{ paragraphAligns: QUOTE_FOOTER_ALIGNS }` (design.md §3). Verificación: `npx tsx --test lib/tenant/branding.test.ts`

## 3. Editor (QUO-09)

- [ ] 3.1 Prop `paragraphAligns` en `RichTextEditor` y su uso en `organization-settings.tsx` (design.md §4). Verificación: `npx tsx --test components/rich-text/rich-text-editor.test.ts`

## 4. Líneas y render (QUO-09, FIN-06)

- [ ] 4.1 `richTextAlignedLines` en `lib/rich-text/lines.ts` y `footerPrintedLines` con alineación (design.md §5 y §6). Verificación: `npx tsx --test lib/rich-text/lines.test.ts lib/quotes/pdf/footer.test.ts`
- [ ] 4.2 `textAlign: "center"` por línea en el pie de `renderQuotePdf` y `renderCustomerReceiptPdf` (design.md §7), sin otros cambios en esos ficheros. Verificación: `npx tsx --test lib/quotes/pdf/pdf.test.ts lib/print/receipt-pdf/render.test.ts lib/print/receipt-pdf/receipt-route.test.ts`

## 5. Pruebas (una por escenario)

QUO-09
- [ ] 5.1 «Centrar un párrafo»: `branding.test.ts`, guardar un pie con el segundo párrafo centrado y volver a leerlo con `quoteFooterFromBranding` conserva `data-text-align="center"` solo en ese párrafo; `rich-text-editor.test.ts`, el valor centrado se carga en el editor sin perder el token
- [ ] 5.2 «Volver a la izquierda»: `branding.test.ts` y `rich-text-editor.test.ts`, transición izquierda → centrada → izquierda sobre el mismo párrafo: tras el último guardado el valor normalizado no contiene `data-text-align` (igual byte a byte al pie original sin centrar) y `footer.test.ts` devuelve todas las líneas `left`
- [ ] 5.3 «Permisos del servidor»: prueba de ruta de `PATCH /api/settings/organization` con dobles de contexto: owner y admin → 200 y pie guardado con el párrafo centrado; manager y staff → 403 y ninguna escritura en `tenant_settings`. Prueba SQL nueva (`supabase/tests/phaseNN_quote_footer_settings_access.sql`, número libre al implementar; 79 y 80 reservados) incluida en el job Database: como owner y admin, la actualización de `branding.quote_footer` con el párrafo centrado afecta a una fila; como manager y staff, a ninguna (`tenant_settings_update_owner_admin`)
- [ ] 5.4 «Solo izquierda y centrada»: `rich-text-editor.test.ts`, con `paragraphAligns` el toolbar tiene el menú de alineación con «Izquierda» y «Centrada» y no tiene los menús de tamaño ni color
- [ ] 5.5 «Pie guardado antes del cambio»: `branding.test.ts`, `footer.test.ts` y `pdf.test.ts`, un pie sin token produce las mismas líneas (todas `left`) y el mismo PDF byte a byte que antes del cambio (fixture fijo)
- [ ] 5.6 «PDF de un presupuesto preparado después»: `footer.test.ts` y `pdf.test.ts` con `pdf-inspect`, un párrafo centrado que ocupa dos líneas impresas produce dos líneas `center` con la coordenada x centrada en `FOOTER_BOX_WIDTH`; el resto en el margen izquierdo; mismo número de líneas y páginas que el mismo pie sin centrar
- [ ] 5.7 «Snapshot de un presupuesto ya preparado»: `pdf.test.ts`, el modelo leído de un `seller_snapshot` sin token pinta el pie a la izquierda aunque `tenant_settings` tenga un pie centrado (la prueba existente «reads the frozen seller snapshot footer and ignores a later settings change» se amplía con el centrado)
- [ ] 5.8 «Saneado de valores no permitidos»: `html.test.ts` y `branding.test.ts`, `right`, `justify`, `span` con tamaño o color, `style`, `class`, `onclick`, `data-text-align` en `li`, `a` o `span`, y HTML con `<script>` → solo quedan el centrado en `<p>` y el vocabulario básico
- [ ] 5.9 «Valor de alineación manipulado»: `html.test.ts`, `CENTER`, `center ` (con espacio), `center;color:red` y `"center" onclick` → el párrafo queda sin token
- [ ] 5.10 «Límites sin cambios»: `branding.test.ts`, cinco líneas con una centrada → rechazado con el mismo error; `richTextLineStats` da el mismo recuento de caracteres y líneas con y sin centrado
- [ ] 5.11 «Otros editores enriquecidos»: `rich-text-editor.test.ts` y `html.test.ts`, con `textStyles` el toolbar y el saneado son los de antes (tamaño, color y las tres alineaciones), y sin opciones el saneado sigue eliminando `data-text-align`; `git diff` no contiene los componentes de pedidos ni `quote-commercial-editor.tsx`

FIN-06
- [ ] 5.12 «Saldo una sola vez», «Fecha y hora de vigencia», «Pagado del todo», «Sin total», «Rótulos estándar», «Rótulos personalizados» y «Hoja de trabajo intacta»: las pruebas existentes de `receipt.test.ts`, `receipt-pdf/render.test.ts` y `work-sheet.test.ts` siguen en verde sin modificarse
- [ ] 5.13 «Pie centrado en el resguardo»: `receipt-pdf/render.test.ts`, pie con un párrafo centrado → sus líneas centradas, el resto a la izquierda; «FALTA POR PAGAR», importes, nota y número de páginas iguales que con el pie sin centrar
- [ ] 5.14 «Pie cambiado después de un resguardo»: `receipt-http.test.ts` o `receipt-route.test.ts`, dos peticiones con `tenant_settings.branding.quote_footer` distinto → el segundo PDF lleva el pie nuevo centrado
- [ ] 5.15 «Pie sin alineación»: `receipt-pdf/render.test.ts`, pie sin token → todas las líneas a la izquierda, como antes

## 6. Verificación y cierre

- [ ] 6.1 Tras el rebase sobre A, repetir las suites completas de PDF y resguardo (`lib/quotes/pdf/*.test.ts`, `lib/print/receipt*.test.ts`, `lib/print/receipt-pdf/*.test.ts`, `lib/print/documents.test.ts`) y registrar el resultado en la PR
- [ ] 6.2 `npm run spec:validate`, `npm run spec:drift` y comprobación semántica explícita requisito → código → prueba, registradas en la PR
- [ ] 6.3 Staging, tenant sintético de pruebas (nunca DEMO como tenant de trabajo): centrar un párrafo del pie, preparar una versión nueva y abrir su PDF; abrir el PDF de una versión preparada antes; abrir el resguardo de un pedido antes y después de centrar; imprimir en A4
- [ ] 6.4 Actualizar `docs/sdd-baseline/evidence/quotes.md` (QUO-09) y `docs/sdd-baseline/evidence/orders-finance.md` (FIN-06, escenarios nuevos) con aprobación, implementación, verificación y columna de disponibilidad, sin marcar como desplegado lo que no esté comprobado
