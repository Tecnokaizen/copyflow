import { isRichTextEmpty } from "@/lib/rich-text/html";
import {
  formatPrintCivilDate,
  printFileCountLabel,
  printFileNames,
} from "@/lib/print/format";
import type {
  PrintBranding,
  PrintFact,
  QuotePrintLine,
  QuotePrintModel,
  QuotePrintTotals,
} from "@/lib/print/types";
import {
  documentMoney,
  documentNumber,
  documentUnitPrice,
} from "@/lib/quotes/pdf/model";
import type { QuoteItem, QuoteVersion, QuoteVersionState } from "@/lib/quotes/types";

export const QUOTE_DRAFT_NOTICE =
  "Borrador: no es el documento comercial enviado al cliente.";

const VERSION_STATE_LABELS: Record<QuoteVersionState, string> = {
  draft: "Borrador",
  prepared: "Preparado",
  sent: "Enviado",
};

/**
 * QUO-07: the document header of the current saved version, as the editor
 * shows it (`editorValues`): draft client data from the quote, prepared or sent
 * client data frozen in the version.
 */
export type QuotePrintHeader = {
  title: string | null;
  description: string;
  terms: string | null;
  issue_date: string;
  valid_until: string | null;
  currency: string;
  prices_include_tax: boolean;
  billing_name: string | null;
  contact_name: string | null;
  tax_id: string | null;
  billing_address: string | null;
  contact_email: string | null;
  contact_phone: string | null;
};

export type QuotePrintSource = {
  reference: string;
  statusName?: string | null;
  serviceName?: string | null;
  /** Client name shown when the header has no billing name. */
  fallbackClientName?: string | null;
  /** Null only for a legacy quote without a current version. */
  version: Pick<
    QuoteVersion,
    "version_number" | "state" | "subtotal" | "tax_total" | "total" | "tax_breakdown"
  > | null;
  header: QuotePrintHeader;
  items: QuoteItem[];
};

function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed || null;
}

function fact(label: string, value: string | null | undefined): PrintFact | null {
  const trimmed = text(value);
  if (!trimmed) return null;
  return { label, value: trimmed };
}

function richOrNull(value: string | null | undefined): string | null {
  return value && !isRichTextEmpty(value) ? value : null;
}

/** QUO-07: lines in position order, amounts formatted from their decimal strings. */
export function quotePrintLines(items: QuoteItem[], currency: string): QuotePrintLine[] {
  return [...items]
    .sort((a, b) => a.position - b.position)
    .map((item) => ({
      id: item.id,
      concept: item.concept,
      unit: text(item.unit),
      quantity: documentNumber(item.quantity),
      unitPrice: documentUnitPrice(item.unit_price, currency),
      discount: `${documentNumber(item.discount_percent)} %`,
      taxRate: `${documentNumber(item.tax_rate)} %`,
      amount: documentMoney(item.total, currency),
      description: richOrNull(item.description),
    }));
}

/** QUO-07/QUO-03: the totals stored in the version, formatted, never recalculated. */
export function quotePrintTotals(
  version: NonNullable<QuotePrintSource["version"]>,
  currency: string
): QuotePrintTotals {
  const money = (value: string) => documentMoney(value, currency);
  return {
    subtotal: money(version.subtotal),
    taxes: version.tax_breakdown.map((tax) => ({
      label: `IVA ${documentNumber(tax.tax_rate)} % · Base ${money(tax.subtotal)}`,
      amount: money(tax.tax_amount),
    })),
    taxTotal: money(version.tax_total),
    total: money(version.total),
  };
}

export function quotePrintModel(
  quote: QuotePrintSource,
  input: {
    files: Array<string | null | undefined>;
    branding: PrintBranding;
  }
): QuotePrintModel {
  const { header, version } = quote;
  const reference = text(quote.reference) ?? "Sin referencia";
  const clientName =
    text(header.billing_name) ?? text(quote.fallbackClientName) ?? "Sin cliente";
  const isDraft = version?.state === "draft";
  const files = printFileNames(input.files);

  return {
    documentTitle: `Presupuesto ${reference} — ${clientName}${isDraft ? " (borrador)" : ""}`,
    kind: "Presupuesto",
    reference,
    title: text(header.title) ?? "Presupuesto",
    branding: input.branding,
    details: [
      version
        ? fact(
            "Versión",
            `${VERSION_STATE_LABELS[version.state]} · versión ${version.version_number}`
          )
        : null,
      fact("Fecha de emisión", formatPrintCivilDate(header.issue_date)),
      fact("Válido hasta", formatPrintCivilDate(header.valid_until)),
      fact("Estado", quote.statusName),
    ].filter((row): row is PrintFact => row !== null),
    client: [
      fact("Cliente", clientName === "Sin cliente" ? null : clientName),
      fact("Contacto", header.contact_name),
      fact("NIF", header.tax_id),
      fact("Dirección", header.billing_address),
      fact("Email", header.contact_email),
      fact("Teléfono", header.contact_phone),
    ].filter((row): row is PrintFact => row !== null),
    service: text(quote.serviceName),
    description: richOrNull(header.description),
    draftNotice: isDraft ? QUOTE_DRAFT_NOTICE : null,
    priceBasis: version
      ? `Precios unitarios ${header.prices_include_tax ? "con IVA incluido" : "sin IVA"}. Importes de partida con IVA.`
      : null,
    lines: version ? quotePrintLines(quote.items, header.currency) : [],
    totals: version ? quotePrintTotals(version, header.currency) : null,
    terms: richOrNull(header.terms),
    files,
    fileCountLabel: printFileCountLabel(files.length),
  };
}
