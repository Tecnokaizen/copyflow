import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDFDocument } from "pdf-lib";

import { customerReceiptModel, type CustomerReceiptSource } from "@/lib/print/receipt";
import { drawnLines } from "@/lib/quotes/pdf/pdf-inspect";
import { ALL_WITNESSES, baseInput, PRIVATE, receiptAmounts, witnessOrder } from "./fixture";
import { renderCustomerReceiptPdf } from "./render";

describe("customer receipt PDF (E4)", () => {
  it("draws the receipt with the configured footer and page numbers, and no witness", async () => {
    const model = customerReceiptModel(witnessOrder() as CustomerReceiptSource, baseInput);
    const buffer = await renderCustomerReceiptPdf(model, undefined, new Date("2026-10-28T10:00:00.000Z"));
    assert.equal(buffer.subarray(0, 5).toString(), "%PDF-");
    const pdf = await PDFDocument.load(buffer);
    assert.equal(pdf.getTitle(), "Resguardo S4C-0020");
    const text = pdf.getPages().flatMap((page) => drawnLines(pdf, page).map((line) => line.text)).join("\n");
    for (const expected of ["RESGUARDO", "S4C-0020", "Impreso: 28/10/2026, 11:00", "Encuadernaciones Magerit", "Cliente Uno",
      "Total del pedido", "643,72 €", "Entregado a cuenta", "540,87 €", "FALTA POR PAGAR", "102,85 €",
      "Importes a fecha de impresión: 28/10/2026, 11:00", "Lugar de recogida", "Tienda Centro", "DESCRIPCIÓN DEL TRABAJO", "Tapa dura, 25 ejemplares.",
      "Taller Norte · Calle Mayor 1 · 910 000 000", "1 / 1"]) {
      assert.ok(text.includes(expected), expected);
    }
    for (const forbidden of [...ALL_WITNESSES, ...PRIVATE]) assert.equal(text.includes(forbidden), false, forbidden);
    assert.equal(buffer.toString("latin1").includes("TESTIGO"), false);
  });

  async function receiptText(extra: Partial<typeof baseInput> = {}) {
    const model = customerReceiptModel(witnessOrder() as CustomerReceiptSource, { ...baseInput, ...extra });
    const pdf = await PDFDocument.load(await renderCustomerReceiptPdf(model));
    const lines = drawnLines(pdf, pdf.getPage(0));
    return { text: lines.map((line) => line.text).join("\n"), lines, pdf };
  }
  const occurrences = (text: string, needle: string) => text.split(needle).length - 1;

  it("FIN-05 Caso SUR4: 643,72 €, 540,87 € y 102,85 € en el texto extraído", async () => {
    const { text } = await receiptText();
    for (const amount of ["643,72 €", "540,87 €", "102,85 €"]) assert.equal(occurrences(text, amount), 1, amount);
  });

  it("FIN-05 Importes con miles: 1.234,56 € dos veces y 0,00 €", async () => {
    const { text } = await receiptText({ amounts: receiptAmounts({ ok: true, total_amount: "1234.56", paid_amount: "0.00", pending_amount: "1234.56" }) });
    assert.equal(occurrences(text, "1.234,56 €"), 2);
    assert.equal(occurrences(text, "0,00 €"), 1);
  });

  it("FIN-06 Saldo una sola vez: sin filas repetidas ni rótulos de pendiente", async () => {
    const { text } = await receiptText();
    assert.equal(occurrences(text, "FALTA POR PAGAR"), 1);
    assert.equal(occurrences(text, "102,85 €"), 1);
    assert.equal(text.includes("Pendiente de cobro"), false);
    assert.equal(text.includes("Falta por abonar"), false);
  });

  it("FIN-06 highlights the balance: bigger than the rows, below them, inside the margins", async () => {
    const { lines, pdf } = await receiptText();
    const find = (needle: string) => {
      const line = lines.find((item) => item.text.includes(needle));
      assert.ok(line, needle);
      return line;
    };
    const paid = find("540,87 €");
    const balance = find("102,85 €");
    const note = find("Importes a fecha de impresión");
    const pickup = find("Tienda Centro");
    assert.ok(balance.y < paid.y, "the block comes after the amount rows");
    assert.ok(note.y < balance.y, "the note goes below the balance");
    assert.ok(balance.y - note.y >= 12, "the note does not touch the amount (A4 check: it did at 7 pt)");
    assert.ok(pickup.y < note.y, "dates and pickup follow the block");
    assert.ok(balance.right <= pdf.getPage(0).getWidth() - 39);
    assert.ok(note.right <= pdf.getPage(0).getWidth() - 39);
  });

  it("FIN-06 Rótulos personalizados y estándar mantienen el bloque FALTA POR PAGAR", async () => {
    const custom = await receiptText({ customLabels: true });
    assert.ok(custom.text.includes("Total pedido") && custom.text.includes("A cuenta"));
    assert.equal(custom.text.includes("Total del pedido"), false);
    assert.equal(custom.text.includes("Entregado a cuenta"), false);
    assert.equal(occurrences(custom.text, "FALTA POR PAGAR"), 1);
    const standard = await receiptText({ customLabels: false });
    assert.ok(standard.text.includes("Total del pedido") && standard.text.includes("Entregado a cuenta"));
  });

  it("FIN-06 Sin total y Pagado del todo", async () => {
    const none = await receiptText({ amounts: receiptAmounts({ ok: true, total_amount: null, paid_amount: "0.00", pending_amount: null }) });
    assert.equal(occurrences(none.text, "Sin definir"), 2);
    const paid = await receiptText({ amounts: receiptAmounts({ ok: true, total_amount: "643.72", paid_amount: "643.72", pending_amount: "0.00" }) });
    assert.equal(occurrences(paid.text, "0,00 €"), 1);
    assert.equal(occurrences(paid.text, "643,72 €"), 2);
  });

  it("FIN-06 keeps the balance block on one page with a long description", async () => {
    const long = Array.from({ length: 120 }, (_, index) => `<p>Línea ${index + 1} de la descripción del trabajo.</p>`).join("");
    const model = customerReceiptModel({ ...witnessOrder(), description: long } as CustomerReceiptSource, baseInput);
    const pdf = await PDFDocument.load(await renderCustomerReceiptPdf(model));
    const pagesWithBalance = pdf.getPages().filter((page) => drawnLines(pdf, page).some((line) => line.text.includes("FALTA POR PAGAR")));
    assert.equal(pagesWithBalance.length, 1);
    const page = pagesWithBalance[0];
    const lines = drawnLines(pdf, page).map((line) => line.text);
    assert.ok(lines.some((text) => text.includes("102,85 €")) && lines.some((text) => text.includes("Importes a fecha de impresión")));
  });

  it("paginates a long description and numbers every page", async () => {
    const long = Array.from({ length: 120 }, (_, index) => `<p>Línea ${index + 1} de la descripción del trabajo.</p>`).join("");
    const model = customerReceiptModel({ ...witnessOrder(), description: long } as CustomerReceiptSource, baseInput);
    const pdf = await PDFDocument.load(await renderCustomerReceiptPdf(model));
    assert.ok(pdf.getPageCount() > 1);
    pdf.getPages().forEach((page, index) => {
      const lines = drawnLines(pdf, page).map((line) => line.text);
      assert.ok(lines.includes(`${index + 1} / ${pdf.getPageCount()}`));
      assert.ok(lines.includes("RESGUARDO"), "the header repeats on every page");
    });
  });
  it("prints reception date, file location and invoice boxes below the description, on one line", async () => {
    const model = customerReceiptModel(
      { ...witnessOrder(), invoice_required: true, invoice_delivered: false } as CustomerReceiptSource,
      { ...baseInput, fileLocation: "Ubicación externa (Google Drive)" }
    );
    const buffer = await renderCustomerReceiptPdf(model);
    const pdf = await PDFDocument.load(buffer);
    const lines = drawnLines(pdf, pdf.getPage(0));
    const find = (text: string) => {
      const line = lines.find((item) => item.text.includes(text));
      assert.ok(line, text);
      return line;
    };
    const description = find("Tapa dura, 25 ejemplares.");
    const received = find("Fecha de recepción");
    const delivery = find("Entrega prevista");
    // PDF y grows upwards: below means a smaller y.
    assert.ok(received.y < description.y, "reception date below the description");
    assert.ok(delivery.y > description.y, "the delivery date stays in the top block");
    assert.ok(find("15/10/2026, 10:30").y < description.y, "Europe/Madrid time of received_at");
    assert.ok(find("Ubicación externa (Google Drive)").y < description.y);
    const required = find("Requiere factura:");
    const delivered = find("Entregada:");
    assert.ok(Math.abs(required.y - delivered.y) < 1, "one line");
    for (const line of lines) assert.ok(line.right <= pdf.getPage(0).getWidth() - 39, `inside the margin: ${line.text}`);
    const raw = buffer.toString("latin1");
    assert.equal(/[☐☑☒]/.test(raw), false, "boxes are drawn, not glyphs");
    assert.equal(raw.includes("TESTIGO"), false);

    const notRequired = customerReceiptModel(
      { ...witnessOrder(), invoice_required: false } as CustomerReceiptSource,
      baseInput
    );
    const other = await PDFDocument.load(await renderCustomerReceiptPdf(notRequired));
    const text = drawnLines(other, other.getPage(0)).map((line) => line.text).join("\n");
    assert.ok(text.includes("Requiere factura:"));
    assert.equal(text.includes("Entregada:"), false, "no delivery boxes when not required");
    assert.ok(text.includes("Sin archivos registrados"));

    const unset = customerReceiptModel(
      { ...witnessOrder(), invoice_required: null, invoice_delivered: null } as CustomerReceiptSource,
      baseInput
    );
    const blank = await PDFDocument.load(await renderCustomerReceiptPdf(unset));
    const blankLines = drawnLines(blank, blank.getPage(0));
    const blankRequired = blankLines.find((line) => line.text.includes("Requiere factura:"));
    const blankDelivered = blankLines.find((line) => line.text.includes("Entregada:"));
    assert.ok(blankRequired && blankDelivered, "Sin indicar prints both groups, empty, to tick by hand");
    assert.ok(Math.abs(blankRequired.y - blankDelivered.y) < 1, "one line");
  });
});

// FIN-06 regression scenarios for QUO-09 (add-quote-footer-center-alignment).
describe("FIN-06 receipt footer alignment (QUO-09)", () => {
  const CENTER_X = 40 + (595.28 - 2 * 40) / 2;
  const centered = '<p>Taller Norte · Calle Mayor 1</p><p data-text-align="center">Horario de lunes a viernes</p>';
  async function render(footer: string) {
    const model = customerReceiptModel(witnessOrder() as CustomerReceiptSource, { ...baseInput, footer });
    const pdf = await PDFDocument.load(await renderCustomerReceiptPdf(model, undefined, new Date("2026-10-28T10:00:00.000Z")));
    const lines = pdf.getPages().flatMap((page) => drawnLines(pdf, page));
    const find = (text: string) => lines.find((line) => line.text.includes(text));
    return { pdf, lines, find, text: lines.map((line) => line.text).join("\n") };
  }

  it("Pie centrado en el resguardo: centered paragraph centered, others left; amounts, block, note and pages unchanged", async () => {
    const withCenter = await render(centered);
    const withoutCenter = await render(centered.replace(' data-text-align="center"', ""));
    const centeredLine = withCenter.find("Horario de lunes a viernes");
    const leftLine = withCenter.find("Taller Norte · Calle Mayor 1");
    assert.ok(centeredLine && leftLine);
    assert.ok(Math.abs((centeredLine.x + centeredLine.right) / 2 - CENTER_X) < 2, `centered (${centeredLine.x}–${centeredLine.right})`);
    assert.ok(Math.abs(leftLine.x - 40) < 0.5);
    assert.equal(withCenter.pdf.getPageCount(), withoutCenter.pdf.getPageCount());
    for (const expected of ["FALTA POR PAGAR", "102,85 €", "643,72 €", "540,87 €", "Importes a fecha de impresión: 28/10/2026, 11:00"]) {
      assert.equal(withCenter.text.split(expected).length, withoutCenter.text.split(expected).length, expected);
      assert.ok(withCenter.text.includes(expected), expected);
    }
    const same = (text: string) => [withCenter.find(text), withoutCenter.find(text)].map((line) => line && [line.x, line.y]);
    for (const text of ["FALTA POR PAGAR", "102,85 €", "Importes a fecha"]) {
      const [a, b] = same(text);
      assert.deepEqual(a, b, `${text} at the same position`);
    }
  });

  it("Pie sin alineación: every footer line at the left margin, as before", async () => {
    const { find } = await render("<p>Taller Norte · Calle Mayor 1</p><p>Horario de lunes a viernes</p>");
    for (const text of ["Taller Norte · Calle Mayor 1", "Horario de lunes a viernes"]) {
      const line = find(text);
      assert.ok(line && Math.abs(line.x - 40) < 0.5, text);
    }
  });
});
