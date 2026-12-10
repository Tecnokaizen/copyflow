// QUO-07 / QUO-08: print sheet of the current saved quote version.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QuotePrintDocument, QuotePrintUnavailable } from "@/components/print/quote-print-document";
import { QUOTE_DRAFT_NOTICE } from "./quote-document";
import { loadHarness, rawItem, rawQuote, rawVersion, VERSION_2 } from "./quote-print-fixture";
import type { QuotePrintModel } from "./types";

async function okModel(quote: unknown): Promise<QuotePrintModel> {
  const result = await loadHarness({ quote }).invoke();
  assert.equal(result.status, "ok");
  if (result.status !== "ok") throw new Error("not ok");
  return result.model;
}

function html(model: QuotePrintModel) {
  return renderToStaticMarkup(createElement(QuotePrintDocument, { model }));
}

const prepared = (overrides: Record<string, unknown> = {}, items = [rawItem(1), rawItem(2)]) =>
  rawVersion({
    state: "prepared",
    version_number: 1,
    locked_at: "2026-12-10T10:00:00Z",
    client_snapshot: {
      name: "Clínica Sol (congelado)",
      billing_name: "Sol Salud SL (congelado)",
      contact_name: "Marta (congelado)",
      tax_id: "B11111111",
      billing_address: "Calle Congelada 2",
      contact_email: "marta@congelado.test",
      contact_phone: "611111111",
    },
    ...overrides,
  }, items);

describe("QUO-07 lines on the quote print sheet", () => {
  it("Borrador guardado: lines in position order, amounts, draft notice and version number", async () => {
    const version = rawVersion({}, [
      rawItem(2, { concept: "Segunda", total: "20.00" }),
      rawItem(1, { concept: "Primera", total: "12.10" }),
    ]);
    const model = await okModel(rawQuote({}, version));
    assert.deepEqual(model.lines.map((line) => line.concept), ["Primera", "Segunda"]);
    assert.deepEqual(model.lines.map((line) => line.amount), ["12,10 EUR", "20,00 EUR"]);
    assert.equal(model.draftNotice, QUOTE_DRAFT_NOTICE);
    assert.equal(model.details.find((row) => row.label === "Versión")?.value, "Borrador · versión 2");
    assert.match(model.documentTitle, /\(borrador\)$/);
    const page = html(model);
    assert.match(page, /Borrador: no es el documento comercial enviado al cliente\./);
    assert.ok(page.indexOf("Primera") < page.indexOf("Segunda"));
    // Draft client data come from the quote row, as in the editor.
    assert.match(page, /Sol Salud \(borrador\)/);
    assert.match(page, /marta@borrador\.test/);
    // The version header is printed, not the quote row title.
    assert.match(page, /Vinilos de escaparate/);
    assert.equal(page.includes("Título de la fila quotes"), false);
  });

  it("Versión preparada: header, frozen client data, lines and totals of that version; no draft notice", async () => {
    const model = await okModel(rawQuote({ current_version_id: VERSION_2 }, prepared({ id: VERSION_2 })));
    const page = html(model);
    assert.equal(model.draftNotice, null);
    assert.equal(page.includes("Borrador:"), false);
    assert.equal(model.details.find((row) => row.label === "Versión")?.value, "Preparado · versión 1");
    assert.match(page, /Sol Salud SL \(congelado\)/);
    assert.match(page, /marta@congelado\.test/);
    assert.equal(page.includes("(borrador)"), false, "draft client data of the quote row are not mixed in");
    assert.equal(page.includes("(ficha)"), false, "live client card data are not mixed in");
    assert.match(page, /Validez 30 días/);
  });

  it("Revisión en borrador sobre una versión enviada: only the current version, read through quotes_current_version_fk", async () => {
    const h = loadHarness({
      quote: rawQuote({}, rawVersion({}, [rawItem(1, { concept: "Solo de la versión 2" })])),
    });
    const result = await h.invoke();
    assert.equal(result.status, "ok");
    if (result.status !== "ok") return;
    const select = h.calls.find((c) => c.table === "quotes" && c.method === "select")?.args[0] as string;
    assert.match(select, /print_version:quote_versions!quotes_current_version_fk/);
    assert.match(select, /items:quote_items!quote_items_version_fk/);
    assert.match(select, /item_count:quote_items!quote_items_version_fk \(count\)/);
    assert.equal(h.calls.some((c) => c.table === "quote_versions" || c.table === "quote_items"), false, "no list of versions or lines is read");
    assert.deepEqual(result.model.lines.map((line) => line.concept), ["Solo de la versión 2"]);
  });

  it("Totales del servidor: the stored totals are printed exactly, never recalculated from the lines", async () => {
    // The two lines add up to 20,00 on purpose: the sheet must print the stored 1.235,00.
    const model = await okModel(rawQuote());
    assert.deepEqual(model.totals, {
      subtotal: "1.020,66 EUR",
      taxes: [{ label: "IVA 21 % · Base 1.020,66 EUR", amount: "214,34 EUR" }],
      taxTotal: "214,34 EUR",
      total: "1.235,00 EUR",
    });
    const page = html(model);
    for (const text of ["Subtotal sin IVA", "1.020,66", "214,34", "1.235,00", "IVA total"]) assert.match(page, new RegExp(text));
    assert.match(page, /Precios unitarios con IVA incluido/);
  });

  it("Borrador sin partidas: «Sin partidas» and the stored totals of the version", async () => {
    const model = await okModel(rawQuote({}, rawVersion({ subtotal: "0", tax_total: "0", total: "0", tax_breakdown: [] }, [])));
    const page = html(model);
    assert.equal(model.lines.length, 0);
    assert.match(page, /Sin partidas/);
    assert.match(page, /Total<\/dt><dd>0,00 EUR/);
  });

  it("Presupuesto de otro tenant: not found, and nothing else is read", async () => {
    const h = loadHarness({ quote: null });
    assert.equal((await h.invoke()).status, "not_found");
    const quoteReads = h.calls.filter((c) => c.table === "quotes");
    assert.ok(quoteReads.some((c) => c.method === "eq" && c.args[0] === "tenant_id" && c.args[1] === "tenant-a"));
    assert.equal(h.calls.some((c) => c.table !== "quotes"), false);
    const loader = readFileSync(new URL("./load-quote.ts", import.meta.url), "utf8");
    assert.match(loader, /requireQuotesAccess\(\)/);
    assert.equal(/service_role|createAdminClient|SERVICE_ROLE/.test(loader), false);
  });

  it("Guardado simultáneo del borrador: one single request carries header, client, version, lines and count", async () => {
    const h = loadHarness();
    await h.invoke();
    const quoteSelects = h.calls.filter((c) => c.table === "quotes" && c.method === "select");
    assert.equal(quoteSelects.length, 1);
    const select = quoteSelects[0].args[0] as string;
    for (const field of ["contact_name", "billing_name", "client:clients", "print_version:", "items:", "item_count:"]) {
      assert.ok(select.includes(field), field);
    }
    assert.deepEqual([...new Set(h.calls.map((c) => c.table))].sort(), ["quote_files", "quotes", "tenant_settings"]);
  });

  it("Versión con 500 partidas: all 500 in order; a short, gapped or repeated read is a failed read", async () => {
    const all = Array.from({ length: 500 }, (_, index) => rawItem(500 - index));
    const model = await okModel(rawQuote({}, rawVersion({}, all)));
    assert.equal(model.lines.length, 500);
    assert.deepEqual(model.lines.slice(0, 3).map((l) => l.concept), ["Partida 1", "Partida 2", "Partida 3"]);
    assert.equal(model.lines[499].concept, "Partida 500");

    const truncated = rawVersion({ item_count: [{ count: 500 }] }, all.slice(0, 499));
    assert.equal((await loadHarness({ quote: rawQuote({}, truncated) }).invoke()).status, "unavailable");
    const gap = rawVersion({}, [rawItem(1), rawItem(3)]);
    assert.equal((await loadHarness({ quote: rawQuote({}, gap) }).invoke()).status, "unavailable");
    const repeated = rawVersion({}, [rawItem(1), rawItem(1)]);
    assert.equal((await loadHarness({ quote: rawQuote({}, repeated) }).invoke()).status, "unavailable");
    const noCount = rawVersion({ item_count: undefined }, [rawItem(1)]);
    assert.equal((await loadHarness({ quote: rawQuote({}, noCount) }).invoke()).status, "unavailable");
  });

  it("Lectura de partidas fallida: no document, no print toolbar or print call, retry of the same address", async () => {
    assert.equal((await loadHarness({ quoteError: { message: "boom" } }).invoke()).status, "unavailable");
    const invalidLine = rawVersion({}, [rawItem(1, { concept: "" })]);
    assert.equal((await loadHarness({ quote: rawQuote({}, invalidLine) }).invoke()).status, "unavailable");
    const missingVersion = rawQuote({ current_version_id: VERSION_2 }, null);
    assert.equal((await loadHarness({ quote: missingVersion }).invoke()).status, "unavailable");

    const page = renderToStaticMarkup(createElement(QuotePrintUnavailable, { retryHref: "/quotes/abc/print" }));
    assert.match(page, /No se pudieron cargar las partidas del presupuesto/);
    assert.match(page, /<a href="\/quotes\/abc\/print">Reintentar<\/a>/);
    for (const forbidden of ["print-toolbar", "print-sheet", "Imprimir", "window.print", "P0004", "Taller Norte"]) {
      assert.equal(page.includes(forbidden), false, forbidden);
    }
    const route = readFileSync(new URL("../../app/quotes/[id]/print/page.tsx", import.meta.url), "utf8");
    assert.match(route, /loaded\.status === "unavailable"/);
    assert.match(route, /QuotePrintUnavailable/);
    assert.equal(route.includes("window.print"), false);
    assert.match(route, /loaded\.status === "ok" \? loaded\.model\.documentTitle : "Presupuesto"/);
    const component = readFileSync(new URL("../../components/print/quote-print-document.tsx", import.meta.url), "utf8");
    assert.equal(component.includes("window.print"), false);
  });

  it("PDF oficial independiente: the loader never touches the official PDF", async () => {
    const h = loadHarness();
    await h.invoke();
    assert.equal(h.calls.some((c) => c.method === "rpc" || c.table === "rpc"), false);
    const loader = readFileSync(new URL("./load-quote.ts", import.meta.url), "utf8");
    for (const name of ["quote_pdf_source_v1", "reserve_quote_pdf_v1", "finish_quote_pdf_v1", "presignGet", "putDocumentOnce", "storage/r2", "quotes/pdf/server"]) {
      assert.equal(loader.includes(name), false, name);
    }
  });
});

describe("QUO-08 divider on the print sheet", () => {
  it("Partida con descripción en la hoja impresa: the description is inside its own line, before the divider", async () => {
    const version = rawVersion({}, [
      rawItem(1, { concept: "Con descripción", description: "<p>Detalle <strong>completo</strong></p>" }),
      rawItem(2, { concept: "Sin descripción" }),
    ]);
    const page = html(await okModel(rawQuote({}, version)));
    const bodies = page.match(/<tbody class="print-quote-line">[\s\S]*?<\/tbody>/g) ?? [];
    assert.equal(bodies.length, 2);
    assert.match(bodies[0], /Con descripción[\s\S]*print-quote-description[\s\S]*Detalle <strong>completo<\/strong>/);
    assert.equal(bodies[1].includes("Detalle"), false);
    const css = readFileSync(new URL("../../components/print/print.css", import.meta.url), "utf8");
    assert.match(css, /\.print-quote-line > tr:last-child > td \{\s*border-bottom:/);
    assert.match(css, /\.print-quote-row \{\s*break-inside: avoid;/);
    assert.match(css, /\.print-block\.print-quote-lines \{\s*break-inside: auto;/);
  });

  it("Partida sin descripción: the divider closes the row itself", async () => {
    const page = html(await okModel(rawQuote({}, rawVersion({}, [rawItem(1)]))));
    const body = page.match(/<tbody class="print-quote-line">([\s\S]*?)<\/tbody>/)?.[1] ?? "";
    assert.equal((body.match(/<tr/g) ?? []).length, 1, "the only row is the last row of the line, so it carries the divider");
  });
});
