import {
  PrintFacts,
  PrintFiles,
  PrintFrame,
  PrintRichText,
} from "@/components/print/print-frame";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import type { QuotePrintModel } from "@/lib/print/types";

/**
 * QUO-07/QUO-08: lines of the current saved version. Each line is its own
 * `tbody` (row + description); the divider is the bottom border of the last
 * row of that `tbody`, so it always comes after the complete description.
 */
function QuotePrintLines({ model }: { model: QuotePrintModel }) {
  if (!model.totals) return null;
  return (
    <section className="print-block print-quote-lines" aria-label="Partidas">
      <h2 className="print-section-title">Partidas</h2>
      {model.priceBasis ? <p className="print-quote-basis">{model.priceBasis}</p> : null}
      {model.lines.length > 0 ? (
        <table className="print-quote-table">
          <thead>
            <tr>
              <th scope="col" className="print-quote-concept">Concepto</th>
              <th scope="col">Cant.</th>
              <th scope="col">Precio ud.</th>
              <th scope="col">Dto.</th>
              <th scope="col">IVA</th>
              <th scope="col">Importe</th>
            </tr>
          </thead>
          {model.lines.map((line) => (
            <tbody key={line.id} className="print-quote-line">
              <tr className="print-quote-row">
                <td className="print-quote-concept">
                  <strong>{line.concept}</strong>
                  {line.unit ? <span className="print-quote-unit">{line.unit}</span> : null}
                </td>
                <td>{line.quantity}</td>
                <td>{line.unitPrice}</td>
                <td>{line.discount}</td>
                <td>{line.taxRate}</td>
                <td>{line.amount}</td>
              </tr>
              {line.description ? (
                <tr className="print-quote-description">
                  <td colSpan={6}>
                    <RichTextContent value={line.description} />
                  </td>
                </tr>
              ) : null}
            </tbody>
          ))}
        </table>
      ) : (
        <p className="print-muted">Sin partidas</p>
      )}
      <dl className="print-quote-totals">
        <div>
          <dt>Subtotal sin IVA</dt>
          <dd>{model.totals.subtotal}</dd>
        </div>
        {model.totals.taxes.map((tax) => (
          <div key={tax.label}>
            <dt>{tax.label}</dt>
            <dd>{tax.amount}</dd>
          </div>
        ))}
        <div>
          <dt>IVA total</dt>
          <dd>{model.totals.taxTotal}</dd>
        </div>
        <div className="print-quote-grand">
          <dt>Total</dt>
          <dd>{model.totals.total}</dd>
        </div>
      </dl>
    </section>
  );
}

export function QuotePrintDocument({ model }: { model: QuotePrintModel }) {
  return (
    <PrintFrame
      branding={model.branding}
      kind={model.kind}
      reference={model.reference}
    >
      {model.draftNotice ? (
        <p className="print-draft-notice" role="note">
          {model.draftNotice}
        </p>
      ) : null}
      <PrintFacts title="Datos" rows={model.details} />
      <PrintFacts title="Cliente" rows={model.client} />
      {model.service ? (
        <section className="print-block">
          <h2 className="print-section-title">Servicio</h2>
          <p className="print-muted">{model.service}</p>
        </section>
      ) : null}
      <h1 className="print-title">{model.title}</h1>
      <PrintRichText title="Descripción" value={model.description} />
      <QuotePrintLines model={model} />
      <PrintRichText title="Condiciones" value={model.terms} />
      <PrintFiles countLabel={model.fileCountLabel} files={model.files} />
    </PrintFrame>
  );
}

/**
 * QUO-07: shown instead of the sheet when the version or its lines could not
 * be read completely. No document, no print toolbar and no print call: only a
 * way to retry loading the same address.
 */
export function QuotePrintUnavailable({ retryHref }: { retryHref: string }) {
  return (
    <main className="print-unavailable">
      <h1>No se pudieron cargar las partidas del presupuesto</h1>
      <p>No se muestra el documento para no imprimirlo incompleto. Puedes reintentar.</p>
      <p>
        <a href={retryHref}>Reintentar</a>
      </p>
    </main>
  );
}
