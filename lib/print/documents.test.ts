import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { WorkSheetDocument } from "@/components/print/order-print-document";
import { QuotePrintDocument } from "@/components/print/quote-print-document";
import { NO_ORDER_FEATURES } from "@/lib/orders/order-features";
import { printBranding, workSheetModel, type WorkSheetSource } from "@/lib/print/order-document";
import { quotePrintModel } from "@/lib/print/quote-document";
import type { PrintBranding } from "@/lib/print/types";

const branding: PrintBranding = printBranding({
  displayName: "Taller Norte",
  logoUrl: "/api/tenant/logo",
  brandColor: "#0f3d2e",
});

const signedUrl =
  "https://files.example/download?X-Amz-Signature=secret-token";
const driveUrl = "https://drive.google.com/folders/secret-folder";
const orderId = "42bb0a10-018a-47be-89b8-e23e39a6c0c4";

function orderMarkup() {
  // Extra keys a row could carry (notes, client notes, Drive link) are never
  // copied: the work sheet builds every block field by field.
  const source = {
    reference: "DEMO-0200",
    title: "Carteles <VIP>",
    description:
      "<p>Instrucción <strong>urgente</strong> y <em>fina</em>.</p><ul><li>corte</li></ul>",
    notes: "<p>Nota <u>interna</u> <s>vieja</s></p>",
    priority: "urgent",
    received_at: "2026-03-15T10:00:00.000Z",
    due_at: "2026-03-16T10:00:00.000Z",
    ready_at: "2026-03-17T10:00:00.000Z",
    delivered_at: null,
    customer_notification_status: "notified",
    external_folder_url: driveUrl,
    client: {
      name: "Traducciones Nexo",
      company_name: "Nexo SL",
      contact_name: "Ana",
      tax_id: "B12345678",
      email: "ana@nexo.test",
      phone: "600000000",
      notes: "nota privada del cliente",
    },
    service: { name: "Cartelería" },
    store: { name: "Centro" },
    entry_channel: { name: "Mostrador" },
    order_context: { name: "Feria" },
    status: { name: "En producción" },
    assigned_team_member: { name: "Luis" },
    file_status: { name: "Listos" },
    quote_status: { name: "Aceptado" },
    payment_status: { name: "Pendiente" },
    delivery_method: { name: "Recogida" },
  } as WorkSheetSource;
  const model = workSheetModel(source, {
    profile: "standard",
    features: NO_ORDER_FEATURES,
    files: ["plano.pdf", "corte.ai", "  ", null],
    branding,
    timeZone: "Europe/Madrid",
  });

  return {
    model,
    html: renderToStaticMarkup(createElement(WorkSheetDocument, { model })),
  };
}

describe("order print document", () => {
  it("prints the standard work sheet, rich text, files and branding, never the notes", () => {
    const { model, html } = orderMarkup();

    assert.equal(model.documentTitle, "Pedido DEMO-0200 — Traducciones Nexo");
    assert.match(html, /Taller Norte/);
    assert.match(html, /src="\/api\/tenant\/logo"/);
    assert.match(html, /Carteles &lt;VIP&gt;/);
    assert.match(html, /<strong>urgente<\/strong>/);
    assert.match(html, /<em>fina<\/em>/);
    assert.equal(html.includes("interna"), false);
    assert.equal(html.includes("vieja"), false);
    assert.match(html, /Traducciones Nexo/);
    assert.match(html, /Nexo SL/);
    assert.match(html, /ana@nexo\.test/);
    assert.match(html, /Cartelería/);
    assert.match(html, /Feria/);
    assert.match(html, /En producción/);
    assert.match(html, /Urgente/);
    assert.match(html, /Luis/);
    assert.match(html, /Fecha de recepción/);
    assert.match(html, /15\/03\/2026/);
    assert.match(html, /Terminado/);
    assert.equal(html.includes("<dt>Entregado</dt>"), false);
    assert.match(html, /Listos/);
    assert.match(html, /Presupuesto del pedido/);
    assert.match(html, /Avisado/);
    assert.match(html, /Recogida/);
    assert.equal(html.includes("Notas internas"), false);
    assert.equal("notes" in model, false);
    assert.match(html, /2 archivos/);
    assert.match(html, /plano\.pdf/);
    assert.match(html, />Imprimir</);
    assert.match(html, />Cerrar</);
  });

  it("omits activity, identifiers, signed urls, drive links and client secrets", () => {
    const { model, html } = orderMarkup();
    const serialized = JSON.stringify(model);

    for (const secret of [
      orderId,
      signedUrl,
      driveUrl,
      "B12345678",
      "nota privada del cliente",
      "storage_key",
      "Actividad",
      "Gestcopy",
      "SUR4",
    ]) {
      assert.equal(serialized.includes(secret), false, secret);
      assert.equal(html.includes(secret), false, secret);
    }
  });

  it("falls back to the tenant name and skips a light brand color", () => {
    const light = printBranding({
      displayName: "Copyflow Demo",
      logoUrl: null,
      brandColor: "#f4f4f4",
    });
    assert.equal(light.displayName, "Copyflow Demo");
    assert.equal(light.logoUrl, null);
    assert.equal(light.brandColor, null);
  });
});

describe("quote print document", () => {
  const header = {
    title: "2 < 5 vinilos",
    description: '<p>Acabado <strong>mate</strong> <a href="https://cliente.test/ref">referencia</a></p>',
    terms: null,
    issue_date: "2026-03-15",
    valid_until: "2026-04-01",
    currency: "EUR",
    prices_include_tax: false,
    billing_name: "Sol Salud",
    contact_name: "Marta",
    tax_id: "B87654321",
    billing_address: null,
    contact_email: "marta@sol.test",
    contact_phone: "611111111",
  };
  const version = {
    version_number: 1,
    state: "sent" as const,
    subtotal: "100.00",
    tax_total: "21.00",
    total: "121.00",
    tax_breakdown: [{ tax_rate: "21", subtotal: "100.00", tax_amount: "21.00", total: "121.00" }],
  };

  it("prints the customer sheet without internal notes, assignee or conversion (QUO-07 adds lines and totals)", () => {
    const model = quotePrintModel(
      {
        reference: "P-014",
        statusName: "Enviado",
        serviceName: "Vinilo",
        version,
        header,
        items: [],
      },
      { files: ["fachada.pdf"], branding }
    );
    const html = renderToStaticMarkup(createElement(QuotePrintDocument, { model }));

    assert.equal(model.documentTitle, "Presupuesto P-014 — Sol Salud");
    assert.match(html, /Taller Norte/);
    assert.match(html, /src="\/api\/tenant\/logo"/);
    assert.match(html, /2 &lt; 5 vinilos/);
    assert.match(html, /<strong>mate<\/strong>/);
    assert.match(html, /Válido hasta/);
    assert.match(html, /2026/);
    assert.match(html, /Enviado · versión 1/);
    assert.match(html, /Vinilo/);
    assert.match(html, /B87654321/);
    assert.match(html, /marta@sol\.test/);
    assert.match(html, /1 archivo/);
    assert.match(html, /fachada\.pdf/);
    // QUO-07 (deliberate change from the original control sheet): totals are printed.
    assert.match(html, /Subtotal sin IVA/);
    assert.match(html, /121,00 EUR/);
    assert.equal(html.includes("SECRETO INTERNO"), false);
    assert.equal(html.includes("Responsable oculto"), false);
    assert.equal(html.includes("DEMO-0999"), false);
    assert.equal(html.includes("Actividad"), false);
  });

  it("omits validity when valid_until is empty", () => {
    const model = quotePrintModel(
      {
        reference: "P-001",
        statusName: "Borrador",
        fallbackClientName: "Ana",
        version: null,
        header: { ...header, valid_until: null, billing_name: null, description: "<p>Texto</p>" },
        items: [],
      },
      { files: [], branding }
    );
    const html = renderToStaticMarkup(createElement(QuotePrintDocument, { model }));
    assert.equal(html.includes("Válido hasta"), false);
    assert.match(html, /0 archivos/);
    assert.match(html, /Ana/);
  });
});

describe("print routes", () => {
  it("keeps order print on the same membership gate as the order read", () => {
    const page = readFileSync(
      new URL("../../app/orders/[id]/print/page.tsx", import.meta.url),
      "utf8"
    );
    const loader = readFileSync(
      new URL("./load-order.ts", import.meta.url),
      "utf8"
    );
    assert.match(loader, /export const loadWorkSheet = cache\(/);
    assert.equal(loader.includes("loadOrderPrint"), false);
    const header = readFileSync(
      new URL("../../components/orders/detail/order-header.tsx", import.meta.url),
      "utf8"
    );

    assert.match(loader, /getCurrentContext\(\)/);
    assert.match(loader, /const tenantId = context\.tenant\.id;/);
    assert.match(loader, /\.eq\("tenant_id", tenantId\)/);
    assert.match(page, /forbidden\(\)/);
    assert.match(page, /title:\s*\{\s*absolute:/);
    assert.equal(loader.includes("activity"), false);
    assert.match(header, /Imprimir pedido/);
    assert.match(header, /\/orders\/\$\{order\.id\}\/print/);
    assert.match(header, /target="_blank"/);
  });

  it("keeps quote print behind the quotes feature and operative roles", () => {
    const page = readFileSync(
      new URL("../../app/quotes/[id]/print/page.tsx", import.meta.url),
      "utf8"
    );
    const loader = readFileSync(
      new URL("./load-quote.ts", import.meta.url),
      "utf8"
    );
    const detail = readFileSync(
      new URL("../../components/quotes/quote-commercial-editor.tsx", import.meta.url),
      "utf8"
    );
    const layout = readFileSync(
      new URL("../../app/quotes/layout.tsx", import.meta.url),
      "utf8"
    );
    const css = readFileSync(
      new URL("../../components/print/print.css", import.meta.url),
      "utf8"
    );

    assert.match(loader, /requireQuotesAccess\(\)/);
    assert.match(loader, /status === 404/);
    assert.match(page, /notFound\(\)/);
    assert.match(page, /forbidden\(\)/);
    assert.match(layout, /canAccessQuotesModule/);
    assert.match(layout, /notFound\(\)/);
    assert.match(detail, /Imprimir presupuesto/);
    assert.match(detail, /\/quotes\/\$\{detail\.quote\.id\}\/print/);
    // QUO-07: one embedded read of quote, client, current version, lines and count.
    assert.match(loader, /QUOTE_PRINT_SELECT/);
    assert.match(loader, /quotes_current_version_fk/);
    assert.equal(loader.includes("quote.notes"), false);
    assert.equal(css.includes("size: A4"), true);
    assert.match(css, /\.print-toolbar[\s\S]*display:\s*none/);
    assert.equal(page.includes("· Gestcopy"), false);
  });
});
