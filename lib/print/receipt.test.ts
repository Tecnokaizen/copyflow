import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { loadCustomerReceipt } from "@/lib/print/load-receipt";
import {
  CUSTOMER_RECEIPT_SELECT,
  customerReceiptModel,
  receiptFilename,
  type CustomerReceiptSource,
} from "@/lib/print/receipt";
import {
  ALL_WITNESSES,
  baseInput,
  PRIVATE,
  receiptAmounts,
  witnessCollection,
  witnessOrder,
} from "@/lib/print/receipt-pdf/fixture";
import { orderLabels } from "@/lib/orders/labels";

const ORDER_ID = "6f1c2f8e-1b2a-4c3d-9e4f-0a1b2c3d4e5f";
const TENANT = "tenant-a";
describe("customer receipt model (E4)", () => {
  it("contains no witness text at all, nor staff, status, priority or files", () => {
    const model = customerReceiptModel(witnessOrder() as CustomerReceiptSource, baseInput);
    const json = JSON.stringify(model);
    for (const text of [...ALL_WITNESSES, ...PRIVATE]) {
      assert.equal(json.includes(text), false, text);
    }
    assert.deepEqual(model.client, [
      { label: "Nombre", value: "Cliente Uno" },
      { label: "Empresa", value: "Empresa Uno" },
      { label: "Teléfono", value: "600 000 001" },
      { label: "Email", value: "uno@example.test" },
    ]);
    assert.deepEqual(model.amounts, [
      { label: "Total del pedido", value: "643,72 €" },
      { label: "Entregado a cuenta", value: "540,87 €" },
    ]);
    assert.deepEqual(model.balance, {
      label: "FALTA POR PAGAR",
      value: "102,85 €",
      note: "Importes a fecha de impresión: 28/10/2026, 11:00",
    });
    assert.deepEqual(model.pickup, { label: "Lugar de recogida", value: "Tienda Centro" });
    // 11/2026: the reception date moved below the description.
    assert.deepEqual(model.dates.map((row) => row.label), ["Entrega prevista"]);
    assert.deepEqual(model.receivedAt, { label: "Fecha de recepción", value: "15/10/2026, 10:30" });
    assert.deepEqual(model.fileLocation, { label: "Ubicación de archivos", value: "Sin archivos registrados" });
    assert.deepEqual(model.invoice, { required: null, delivered: null });
    assert.equal(model.descriptionTitle, "Descripción del trabajo");
    assert.deepEqual(model.descriptionLines, ["Encuadernación", "Tapa dura, 25 ejemplares.", "Estampación en dorado."]);
    assert.equal(model.filename, "Resguardo-S4C-0020.pdf");
    assert.equal(model.printedAt, "28/10/2026, 11:00");
  });

  const sources = () => witnessOrder() as CustomerReceiptSource;
  const withAmounts = (raw: unknown, extra: Partial<typeof baseInput> = {}) =>
    customerReceiptModel(sources(), { ...baseInput, ...extra, amounts: receiptAmounts(raw) });
  const collection = (total: string | null, paid: string, pending: string | null) => ({
    ok: true,
    total_amount: total,
    paid_amount: paid,
    pending_amount: pending,
  });

  it("FIN-05 Caso SUR4: 643,72 / 540,87 / 102,85", () => {
    const model = withAmounts(collection("643.72", "540.87", "102.85"));
    assert.equal(model.amounts[0].value, "643,72 €");
    assert.equal(model.amounts[1].value, "540,87 €");
    assert.equal(model.balance.value, "102,85 €");
  });

  it("FIN-05 Importes con miles: 1.234,56 € dos veces y 0,00 €", () => {
    const model = withAmounts(collection("1234.56", "0.00", "1234.56"));
    assert.equal(model.amounts[0].value, "1.234,56 €");
    assert.equal(model.amounts[1].value, "0,00 €");
    assert.equal(model.balance.value, "1.234,56 €");
  });

  it("FIN-06 Pagado del todo: el bloque muestra 0,00 €", () => {
    assert.equal(withAmounts(collection("643.72", "643.72", "0.00")).balance.value, "0,00 €");
  });

  it("FIN-06/FIN-08 Sin total (legítimo): total y saldo dicen «Sin definir»", () => {
    const model = withAmounts(collection(null, "0.00", null));
    assert.equal(model.amounts[0].value, "Sin definir");
    assert.equal(model.amounts[1].value, "0,00 €");
    assert.equal(model.balance.value, "Sin definir");
  });

  it("FIN-06 Fecha y hora de vigencia: la nota usa la misma hora que la cabecera, en la zona del tenant", () => {
    for (const [timeZone, printedAt, expected] of [
      ["Europe/Madrid", "2026-10-28T10:00:00.000Z", "28/10/2026, 11:00"],
      ["Atlantic/Canary", "2026-06-30T23:30:00.000Z", "01/07/2026, 00:30"],
      ["America/Mexico_City", "2026-12-02T03:15:00.000Z", "01/12/2026, 21:15"],
    ] as const) {
      const model = withAmounts(witnessCollection, { timeZone, printedAt: new Date(printedAt) });
      assert.equal(model.printedAt, expected);
      assert.equal(model.balance.note, `Importes a fecha de impresión: ${expected}`);
    }
  });

  it("FIN-06 Rótulos estándar: filas estándar y bloque FALTA POR PAGAR", () => {
    const model = withAmounts(witnessCollection, { customLabels: false });
    const labels = orderLabels({ custom: false });
    assert.deepEqual(model.amounts.map((row) => row.label), [labels.total, labels.paid]);
    assert.deepEqual(model.amounts.map((row) => row.label), ["Total del pedido", "Entregado a cuenta"]);
    assert.equal(model.balance.label, "FALTA POR PAGAR");
    assert.equal(model.businessName, "Taller Norte");
    assert.equal(model.brandColor, "#0f3d2e");
    assert.equal(model.footer, baseInput.footer);
  });

  it("FIN-06 Rótulos personalizados: juego del tenant, ningún rótulo estándar y el mismo bloque", () => {
    const model = withAmounts(witnessCollection, { customLabels: true });
    const custom = orderLabels({ custom: true });
    const standard = orderLabels({ custom: false });
    assert.deepEqual(model.amounts.map((row) => row.label), [custom.total, custom.paid]);
    assert.notEqual(custom.total, standard.total);
    assert.notEqual(custom.paid, standard.paid);
    assert.deepEqual(model.amounts.map((row) => row.label), ["Total pedido", "A cuenta"]);
    const text = JSON.stringify(model);
    for (const label of [standard.total, standard.paid, standard.due, custom.due]) {
      assert.equal(text.includes(label), false, label);
    }
    assert.equal(model.balance.label, "FALTA POR PAGAR");
    assert.equal(model.descriptionTitle, "Descripción del trabajo");
  });

  it("skips the service when the description already names it, and the store when there is none", () => {
    const model = customerReceiptModel(
      { ...witnessOrder(), description: "<p>ENCUADERNACION en tapa dura</p>", store: null } as CustomerReceiptSource,
      baseInput
    );
    assert.deepEqual(model.descriptionLines, ["ENCUADERNACION en tapa dura"]);
    assert.equal(model.pickup, null);
  });

  it("prints the invoice states and the safe file location it is given", () => {
    const model = customerReceiptModel(
      { ...witnessOrder(), invoice_required: true, invoice_delivered: false } as CustomerReceiptSource,
      { ...baseInput, fileLocation: "Ubicación externa (Google Drive)" }
    );
    assert.deepEqual(model.invoice, { required: true, delivered: false });
    assert.equal(model.fileLocation.value, "Ubicación externa (Google Drive)");
    const notRequired = customerReceiptModel(
      { ...witnessOrder(), invoice_required: false, invoice_delivered: true } as CustomerReceiptSource,
      baseInput
    );
    assert.deepEqual(notRequired.invoice, { required: false, delivered: null }, "delivery only when required");
  });

  it("builds a safe file name from the reference only", () => {
    assert.equal(receiptFilename("S4C-0020"), "Resguardo-S4C-0020.pdf");
    assert.equal(receiptFilename('A/../"b"; x.pdf\r\n'), "Resguardo-A-b-x-pdf.pdf");
    assert.equal(receiptFilename("Ñandú 12"), "Resguardo-Nandu-12.pdf");
    assert.equal(receiptFilename(""), "Resguardo-pedido.pdf");
    assert.equal(receiptFilename(null), "Resguardo-pedido.pdf");
    assert.match(receiptFilename("x".repeat(500)), /^Resguardo-x{64}\.pdf$/);
  });

  it("keeps a closed select without notes, staff, status or files", () => {
    for (const forbidden of ["notes", "external_folder_url", "team_members", "status", "priority", "order_files", "payments", "*"]) {
      assert.equal(CUSTOMER_RECEIPT_SELECT.includes(forbidden), false, forbidden);
    }
  });
});

describe("customer receipt loader (E4)", () => {
  function fake(options: { orderTenant?: string; customLabels?: boolean; attached?: number; collection?: unknown; rpcError?: boolean } = {}) {
    const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
    const client = {
      calls,
      async rpc(name: string, args: Record<string, unknown>) {
        calls.push({ table: `rpc:${name}`, method: "rpc", args: [args] });
        if (name === "tenant_has_feature") return { data: args.p_code === "order_custom_labels" && options.customLabels === true, error: null };
        if (name === "order_collection_v1") {
          if (options.rpcError) return { data: null, error: { message: "boom /var/task" } };
          return { data: options.collection === undefined ? witnessCollection : options.collection, error: null };
        }
        throw new Error(name);
      },
      from(table: string) {
        const filters: Array<[string, unknown]> = [];
        let selected = "";
        const chain: Record<string, unknown> = {};
        for (const method of ["select", "eq", "is"]) {
          chain[method] = (...args: unknown[]) => {
            calls.push({ table, method, args });
            if (method === "select") selected = String(args[0]);
            if (method === "eq") filters.push([String(args[0]), args[1]]);
            return chain;
          };
        }
        chain.then = (onFulfilled: (value: unknown) => unknown) => {
          if (table !== "order_files") throw new Error(table);
          return Promise.resolve({ data: null, count: options.attached ?? 0, error: null }).then(onFulfilled);
        };
        chain.maybeSingle = async () => {
          const tenant = filters.find(([key]) => key === "tenant_id")?.[1];
          const own = tenant === (options.orderTenant ?? TENANT);
          if (table === "orders" && selected === "external_folder_url") {
            return { data: own ? { external_folder_url: witnessOrder().external_folder_url } : null, error: null };
          }
          if (table === "orders") return { data: own ? witnessOrder() : null, error: null };
          if (table === "tenant_settings") {
            return {
              data: {
                business_name: "Taller Norte",
                timezone: "Europe/Madrid",
                branding: {
                  quote_footer: "<p>Pie configurado</p>",
                  logo: { storage_key: `branding/${TENANT}/logo/11111111-1111-4111-8111-111111111111`, content_type: "image/png" },
                },
              },
              error: null,
            };
          }
          throw new Error(table);
        };
        return chain;
      },
    };
    return client;
  }

  it("binds every read to the session tenant and never prints a witness", async () => {
    const supabase = fake({ customLabels: true });
    const loaded = await loadCustomerReceipt(ORDER_ID, { supabase: supabase as never, tenant: { id: TENANT, name: "Taller" } });
    assert.equal(loaded.status, "ok");
    if (loaded.status !== "ok") return;
    for (const text of ALL_WITNESSES) assert.equal(JSON.stringify(loaded).includes(text), false, text);
    assert.equal(loaded.model.footer, "<p>Pie configurado</p>");
    assert.equal(loaded.model.amounts[0].label, "Total pedido");
    assert.equal(loaded.model.balance.label, "FALTA POR PAGAR");
    assert.equal(loaded.model.balance.value, "102,85 €");
    assert.equal(loaded.logo?.contentType, "image/png");
    const tables = new Set(supabase.calls.map((call) => call.table));
    assert.deepEqual([...tables].sort(), ["order_files", "orders", "rpc:order_collection_v1", "rpc:tenant_has_feature", "tenant_settings"]);
    assert.deepEqual(
      supabase.calls.filter((call) => call.table === "orders" && call.method === "eq").map((call) => call.args),
      [["id", ORDER_ID], ["tenant_id", TENANT], ["id", ORDER_ID], ["tenant_id", TENANT]]
    );
    assert.deepEqual(supabase.calls.find((call) => call.table === "orders" && call.method === "select")?.args, [CUSTOMER_RECEIPT_SELECT]);
    // The Drive URL of the witness order is reduced to the name of the service.
    assert.equal(loaded.model.fileLocation.value, "Ubicación externa (Google Drive)");
    assert.deepEqual(
      supabase.calls.filter((call) => call.table === "order_files").map((call) => [call.method, ...call.args]),
      [["select", "id", { count: "exact", head: true }], ["eq", "tenant_id", TENANT], ["eq", "order_id", ORDER_ID], ["eq", "status", "ready"], ["is", "deleted_at", null]]
    );
  });

  it("answers not_found for another tenant or a malformed id", async () => {
    const foreign = fake({ orderTenant: "tenant-b" });
    assert.equal((await loadCustomerReceipt(ORDER_ID, { supabase: foreign as never, tenant: { id: TENANT, name: "T" } })).status, "not_found");
    assert.equal(foreign.calls.some((call) => call.table === "rpc:order_collection_v1"), false);
    const malformed = fake();
    assert.equal((await loadCustomerReceipt("../x", { supabase: malformed as never, tenant: { id: TENANT, name: "T" } })).status, "not_found");
    assert.equal(malformed.calls.length, 0);
  });

  it("FIN-07 answers amounts_unavailable when the RPC fails or its answer is not reliable", async () => {
    const bad = [
      { name: "rpc error", options: { rpcError: true } },
      { name: "not ok", options: { collection: { ...witnessCollection, ok: false } } },
      { name: "missing pending", options: { collection: { ok: true, total_amount: "1.00", paid_amount: "0.00" } } },
      { name: "negative balance", options: { collection: { ok: true, total_amount: "1.00", paid_amount: "2.00", pending_amount: "-1.00" } } },
    ];
    for (const { name, options } of bad) {
      const supabase = fake(options);
      const loaded = await loadCustomerReceipt(ORDER_ID, { supabase: supabase as never, tenant: { id: TENANT, name: "T" } });
      assert.deepEqual(loaded, { status: "amounts_unavailable" }, name);
    }
  });

  it("drops a logo stored under another tenant", async () => {
    const supabase = fake({ orderTenant: "tenant-z" });
    const loaded = await loadCustomerReceipt(ORDER_ID, { supabase: supabase as never, tenant: { id: "tenant-z", name: "Z" } });
    assert.equal(loaded.status, "ok");
    assert.equal(loaded.status === "ok" && loaded.logo, null);
  });
});
