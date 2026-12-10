import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";
import { PDFDocument } from "pdf-lib";

import { loadCustomerReceipt } from "@/lib/print/load-receipt";
import { drawnLines } from "@/lib/quotes/pdf/pdf-inspect";
import { assertAmountsUnavailablePage } from "@/lib/print/receipt-http-assertions";
import { isUuid } from "@/lib/team/payload";
import { witnessCollection, witnessOrder } from "./fixture";
import { renderCustomerReceiptPdf } from "./render";

const ORDER_ID = "6f1c2f8e-1b2a-4c3d-9e4f-0a1b2c3d4e5f";

// The route wired to the REAL loader, validation and renderer; only the
// session, the logo and the database client are fakes. Covers FIN-05, FIN-07
// and FIN-08 end to end.
describe("GET /api/orders/[id]/receipt with the real loader (FIN-05, FIN-07, FIN-08)", () => {
  type Rpc = { data: unknown; error: { message: string } | null };

  function wired(answers: Rpc[], options: { orderTenant?: string; branding?: () => unknown } = {}) {
    const rpcCalls: Array<[string, unknown]> = [];
    let collection = 0;
    const supabase = {
      async rpc(name: string, args: Record<string, unknown>) {
        rpcCalls.push([name, args]);
        if (name === "tenant_has_feature") return { data: false, error: null };
        if (name === "order_collection_v1") return answers[Math.min(collection++, answers.length - 1)];
        throw new Error(name);
      },
      from(table: string) {
        const filters: Array<[string, unknown]> = [];
        const chain: Record<string, unknown> = {};
        for (const method of ["select", "eq", "is"]) {
          chain[method] = (...args: unknown[]) => {
            if (method === "eq") filters.push([String(args[0]), args[1]]);
            return chain;
          };
        }
        chain.then = (onFulfilled: (value: unknown) => unknown) =>
          Promise.resolve({ data: null, count: 0, error: null }).then(onFulfilled);
        chain.maybeSingle = async () => {
          const own = filters.find(([key]) => key === "tenant_id")?.[1] === (options.orderTenant ?? "tenant-a");
          if (table === "orders") return { data: own ? witnessOrder() : null, error: null };
          if (table === "tenant_settings") {
            return { data: { business_name: "Taller Norte", timezone: "Europe/Madrid", branding: options.branding?.() ?? null }, error: null };
          }
          throw new Error(table);
        };
        return chain;
      },
    };
    const deps: Record<string, unknown> = {
      "next/server": { NextRequest: Request },
      "@/lib/http/operational-cache": {
        operationalJson: (body: unknown, init?: ResponseInit) => {
          const headers = new Headers(init?.headers);
          headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
          return Response.json(body, { ...init, headers });
        },
      },
      "@/lib/tenant/access-response": {
        requireCurrentAccess: async () => ({
          ok: true,
          context: { tenant: { id: "tenant-a", name: "Taller", slug: "a" }, user: { id: "u" } },
        }),
      },
      "@/lib/supabase/server": { createClient: async () => supabase },
      "@/lib/team/payload": { isUuid },
      "@/lib/print/load-receipt": { loadCustomerReceipt },
      "@/lib/print/receipt-logo": { loadReceiptLogo: async () => undefined },
      "@/lib/print/receipt-pdf/render": { renderCustomerReceiptPdf },
    };
    const source = readFileSync(path.join(process.cwd(), "app/api/orders/[id]/receipt/route.ts"), "utf8");
    const js = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const mod = { exports: {} as Record<string, (request: Request, context: unknown) => Promise<Response>> };
    new Function("require", "module", "exports", js)((name: string) => {
      if (!(name in deps)) throw new Error(`Unexpected dependency ${name}`);
      return deps[name];
    }, mod, mod.exports);
    return {
      rpcCalls,
      get: () =>
        mod.exports.GET(new Request(`https://a.local/api/orders/${ORDER_ID}/receipt`), {
          params: Promise.resolve({ id: ORDER_ID }),
        }),
    };
  }

  const ok = (total: string | null, paid: string, pending: string | null): Rpc => ({
    data: { ok: true, total_amount: total, paid_amount: paid, pending_amount: pending },
    error: null,
  });

  async function textOf(response: Response) {
    const pdf = await PDFDocument.load(Buffer.from(await response.arrayBuffer()));
    return pdf.getPages().flatMap((page) => drawnLines(pdf, page).map((line) => line.text)).join("\n");
  }

  it("FIN-05 Cobro registrado después de la primera impresión: dos PDF distintos, ambos no-store", async () => {
    const h = wired([ok("643.72", "0.00", "643.72"), ok("643.72", "540.87", "102.85")]);
    const first = await h.get();
    const second = await h.get();
    for (const response of [first, second]) {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("Content-Type"), "application/pdf");
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    }
    const firstText = await textOf(first);
    const secondText = await textOf(second);
    assert.ok(firstText.includes("643,72 €") && firstText.includes("0,00 €"));
    assert.equal(firstText.includes("540,87 €"), false);
    assert.ok(secondText.includes("540,87 €") && secondText.includes("102,85 €"));
    assert.equal(h.rpcCalls.filter(([name]) => name === "order_collection_v1").length, 2, "read again every time");
  });

  it("FIN-07 Lectura de importes fallida: 503 HTML sin PDF", async () => {
    const response = await wired([{ data: null, error: { message: "timeout /var/task" } }]).get();
    assert.equal(response.status, 503);
    assertAmountsUnavailablePage(response, await response.text());
  });

  it("FIN-08 respuestas no fiables: 503 HTML sin PDF y sin «Sin definir», «0,00 €» ni «—»", async () => {
    const base = { ok: true, total_amount: "643.72", paid_amount: "540.87", pending_amount: "102.85" };
    const drop = (field: string) => {
      const copy: Record<string, unknown> = { ...base };
      delete copy[field];
      return copy;
    };
    const cases: Array<[string, unknown]> = [
      ["ok false", { ...base, ok: false }],
      ["objeto no válido", "texto"],
      ["falta total_amount", drop("total_amount")],
      ["falta paid_amount", drop("paid_amount")],
      ["falta pending_amount", drop("pending_amount")],
      ["cobrado nulo", { ...base, paid_amount: null }],
      ["saldo con total nulo", { ...base, total_amount: null }],
      ["importe malformado", { ...base, total_amount: "643,72" }],
      ["saldo negativo", { ok: true, total_amount: "10.00", paid_amount: "15.00", pending_amount: "-5.00" }],
      ["cobrado mayor que el total", { ok: true, total_amount: "10.00", paid_amount: "15.00", pending_amount: "5.00" }],
      ["un céntimo de diferencia", { ...base, pending_amount: "102.84" }],
    ];
    for (const [name, data] of cases) {
      const response = await wired([{ data, error: null }]).get();
      assert.equal(response.status, 503, name);
      const body = await response.text();
      assertAmountsUnavailablePage(response, body);
      for (const forbidden of ["Sin definir", "0,00 €", "—", "FALTA POR PAGAR"]) {
        assert.equal(body.includes(forbidden), false, `${name}: ${forbidden}`);
      }
    }
  });

  it("FIN-08 Total nulo legítimo: PDF con «Sin definir» en total y saldo", async () => {
    const response = await wired([ok(null, "0.00", null)]).get();
    assert.equal(response.status, 200);
    const text = await textOf(response);
    assert.equal((text.match(/Sin definir/g) ?? []).length, 2);
    assert.ok(text.includes("FALTA POR PAGAR"));
  });

  it("FIN-07 Pedido de otro tenant: 404 JSON y los importes no se leen", async () => {
    const h = wired([{ data: witnessCollection, error: null }], { orderTenant: "tenant-b" });
    const response = await h.get();
    assert.equal(response.status, 404);
    assert.ok(response.headers.get("Content-Type")?.includes("application/json"));
    assert.equal(h.rpcCalls.some(([name]) => name === "order_collection_v1"), false);
  });

  it("FIN-06 Pie cambiado después de un resguardo: the next receipt uses the current footer with its centered paragraph (QUO-09)", async () => {
    let footer = "<p>Taller Norte</p><p>Horario de lunes a viernes</p>";
    const route = wired([ok("643.72", "540.87", "102.85")], { branding: () => ({ quote_footer: footer }) });
    const lineOf = async (response: Response) => {
      const pdf = await PDFDocument.load(Buffer.from(await response.arrayBuffer()));
      return pdf.getPages().flatMap((page) => drawnLines(pdf, page)).find((line) => line.text.includes("Horario de lunes a viernes"));
    };
    const before = await lineOf(await route.get());
    footer = '<p>Taller Norte</p><p data-text-align="center">Horario de lunes a viernes</p>';
    const after = await lineOf(await route.get());
    assert.ok(before && after);
    assert.ok(Math.abs(before.x - 40) < 0.5, "left before the change");
    assert.ok(Math.abs((after.x + after.right) / 2 - (40 + (595.28 - 80) / 2)) < 2, "centered after the change");
  });
});
