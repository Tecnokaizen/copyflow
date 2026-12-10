// Test/evidence only. Never imported by production code.
// Raw rows as PostgREST returns them for `QUOTE_PRINT_SELECT` (QUO-07).
import { readFileSync } from "node:fs";
import ts from "typescript";
import { commercialStatus } from "../quotes/creation";
import { editorValues } from "../quotes/editor";
import * as quoteTypes from "../quotes/types";
import { printBranding } from "./order-document";
import { quotePrintModel } from "./quote-document";
import type { QuotePrintLoad } from "./load-quote";

export const QUOTE_ID = "ea460000-0000-4000-8000-000000000001";
export const VERSION_2 = "ea460000-0000-4000-8000-000000000002";

export type RawItem = Record<string, unknown>;

export function rawItem(position: number, overrides: RawItem = {}): RawItem {
  return {
    id: `item-${position}`,
    position,
    concept: `Partida ${position}`,
    description: null,
    quantity: "1.000000",
    unit: "ud",
    unit_price: "10.000000",
    discount_percent: "0.000000",
    tax_rate: "21.000000",
    subtotal: "8.26",
    tax_amount: "1.74",
    total: "10.00",
    ...overrides,
  };
}

export function rawVersion(overrides: Record<string, unknown> = {}, items: RawItem[] = [rawItem(1), rawItem(2)]) {
  return {
    id: VERSION_2,
    quote_id: QUOTE_ID,
    version_number: 2,
    state: "draft",
    title: "Vinilos de escaparate",
    description: "<p>Corte y colocación</p>",
    terms: "<p>Validez 30 días</p>",
    issue_date: "2026-12-10",
    valid_until: "2027-01-09",
    currency: "EUR",
    prices_include_tax: true,
    subtotal: "1020.66",
    tax_total: "214.34",
    total: "1235.00",
    tax_breakdown: [{ tax_rate: "21", subtotal: "1020.66", tax_amount: "214.34", total: "1235.00" }],
    pdf_file_id: null,
    created_at: "2026-12-10T09:00:00Z",
    locked_at: null,
    sent_at: null,
    row_version: 3,
    client_manual_fields: null,
    client_snapshot: {},
    items,
    item_count: [{ count: items.length }],
    ...overrides,
  };
}

export function rawQuote(overrides: Record<string, unknown> = {}, version: Record<string, unknown> | null = rawVersion()) {
  return {
    id: QUOTE_ID,
    reference: "P0004",
    title: "Título de la fila quotes (no se imprime)",
    description: "<p>Descripción de la fila quotes</p>",
    notes: null,
    internal_notes: "nota interna privada",
    valid_until: null,
    contact_name: "Marta (borrador)",
    contact_email: "marta@borrador.test",
    contact_phone: "600000001",
    billing_name: "Sol Salud (borrador)",
    tax_id: "B00000001",
    billing_address: "Calle Borrador 1",
    issue_date: "2026-12-01",
    currency: "EUR",
    prices_include_tax: true,
    subtotal: "1020.66",
    tax_total: "214.34",
    total: "1235.00",
    current_version_id: version ? (version.id as string) : null,
    accepted_version_id: null,
    converted_order_id: null,
    created_at: "2026-12-01T09:00:00Z",
    updated_at: "2026-12-10T09:00:00Z",
    row_version: 7,
    current_version: version ? { version_number: version.version_number, state: version.state } : null,
    status: { id: "s1", name: "Borrador", code: "draft", color: null },
    client: { id: "c1", name: "Clínica Sol (ficha)", contact_name: "Ficha", company_name: "Ficha SL", tax_id: "B99999999", email: "ficha@test", phone: "699999999" },
    service: { id: "sv1", name: "Vinilo" },
    assignee: { id: "a1", name: "Responsable oculto" },
    converted_order: null,
    print_version: version,
    ...overrides,
  };
}

export type Call = { table: string; method: string; args: unknown[] };

/** Runs the real `lib/print/load-quote.ts` against a recorded Supabase double. */
export function loadHarness(options: {
  quote?: unknown;
  quoteError?: unknown;
  denied?: boolean;
  status404?: boolean;
} = {}) {
  const calls: Call[] = [];
  const supabase = {
    from(table: string) {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "maybeSingle", "is", "order", "rpc", "insert", "update"]) {
        chain[method] = (...args: unknown[]) => {
          calls.push({ table, method, args });
          return chain;
        };
      }
      chain.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(
          table === "quotes"
            ? { data: options.quoteError ? null : (options.quote === undefined ? rawQuote() : options.quote), error: options.quoteError ?? null }
            : table === "tenant_settings"
              ? { data: { business_name: "Taller Norte", branding: {} }, error: null }
              : { data: [], error: null }
        ).then(resolve);
      return chain;
    },
    rpc(...args: unknown[]) {
      calls.push({ table: "rpc", method: "rpc", args });
      return Promise.resolve({ data: null, error: null });
    },
  };
  const deps: Record<string, unknown> = {
    "server-only": {},
    react: { cache: (fn: unknown) => fn },
    "@/lib/print/order-document": { printBranding },
    "@/lib/print/quote-document": { quotePrintModel },
    "@/lib/quotes/creation": { commercialStatus },
    "@/lib/quotes/editor": { editorValues },
    "@/lib/quotes/guard": {
      requireQuotesAccess: async () =>
        options.denied || options.status404
          ? { ok: false, response: { status: options.status404 ? 404 : 403 } }
          : { ok: true, supabase, context: { tenant: { id: "tenant-a", name: "Taller Norte" } } },
    },
    "@/lib/quotes/types": quoteTypes,
    "@/lib/tenant/branding": {
      publicOrganizationIdentity: () => ({ display_name: "Taller Norte", logo_url: null, branding: { brand_color: null } }),
    },
    "@/lib/team/payload": { isUuid: () => true },
  };
  const code = ts.transpileModule(readFileSync(new URL("./load-quote.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = {
    exports: {} as {
      loadQuotePrint: (id: string) => Promise<QuotePrintLoad>;
      completeQuoteLines: (rows: unknown, count: unknown) => unknown;
      QUOTE_PRINT_SELECT: string;
    },
  };
  new Function("require", "module", "exports", code)((name: string) => {
    if (!(name in deps)) throw new Error(`Unexpected dependency ${name}`);
    return deps[name];
  }, mod, mod.exports);
  return { calls, module: mod.exports, invoke: () => mod.exports.loadQuotePrint(QUOTE_ID) };
}
