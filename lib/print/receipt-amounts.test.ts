import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { loadReceiptAmounts, validateReceiptAmounts } from "@/lib/print/receipt-amounts";

const ORDER_ID = "6f1c2f8e-1b2a-4c3d-9e4f-0a1b2c3d4e5f";
type Raw = Record<string, unknown>;
const good = (): Raw => ({ ok: true, total_amount: "643.72", paid_amount: "540.87", pending_amount: "102.85" });
const without = (field: string, base: Raw = good()): Raw => {
  const copy = { ...base };
  delete copy[field];
  return copy;
};
const reason = (raw: unknown) => {
  const result = validateReceiptAmounts(raw);
  assert.equal(result.status, "unavailable", JSON.stringify(raw));
  return result.status === "unavailable" ? result.reason : "";
};

describe("validateReceiptAmounts (FIN-08)", () => {
  it("accepts a complete and coherent answer and returns the strings untouched", () => {
    assert.deepEqual(validateReceiptAmounts(good()), {
      status: "ok",
      amounts: { total: "643.72", paid: "540.87", pending: "102.85" },
    });
  });

  it("FIN-08 Respuesta sin éxito: ok false, ok ausente y objetos no válidos", () => {
    assert.equal(reason({ ...good(), ok: false }), "not_ok");
    assert.equal(reason(without("ok")), "not_ok");
    assert.equal(reason({ ...good(), ok: "true" }), "not_ok");
    for (const raw of [null, undefined, [], "texto", 12, true]) assert.equal(reason(raw), "not_an_object");
  });

  it("FIN-08 Falta total_amount: distinto de total_amount null", () => {
    assert.equal(reason(without("total_amount")), "field_missing:total_amount");
    assert.equal(validateReceiptAmounts({ ...good(), total_amount: null, pending_amount: null, paid_amount: "0.00" }).status, "ok");
  });

  it("FIN-08 Falta paid_amount", () => {
    assert.equal(reason(without("paid_amount")), "field_missing:paid_amount");
  });

  it("FIN-08 Falta pending_amount, con total definido y con total nulo", () => {
    assert.equal(reason(without("pending_amount")), "field_missing:pending_amount");
    assert.equal(reason(without("pending_amount", { ...good(), total_amount: null, paid_amount: "0.00" })), "field_missing:pending_amount");
  });

  it("FIN-08 Total nulo legítimo: tres campos presentes, total y saldo nulos", () => {
    assert.deepEqual(validateReceiptAmounts({ ok: true, total_amount: null, paid_amount: "0.00", pending_amount: null }), {
      status: "ok",
      amounts: { total: null, paid: "0.00", pending: null },
    });
  });

  it("FIN-08 Saldo con total nulo", () => {
    assert.equal(reason({ ok: true, total_amount: null, paid_amount: "0.00", pending_amount: "10.00" }), "pending_without_total");
  });

  it("FIN-08 Cobrado nulo", () => {
    assert.equal(reason({ ...good(), paid_amount: null }), "paid_null");
  });

  it("FIN-08 Saldo nulo con total definido", () => {
    assert.equal(reason({ ...good(), pending_amount: null }), "pending_missing_with_total");
  });

  it("FIN-08 Importe malformado en cada campo: nunca null ni «Sin definir»", () => {
    for (const value of ["12,3", 12.3, "abc", "", "-1.00", "1.234", "1.0", " 1.00", "1.00 ", "1e2", "+1.00", {}, []]) {
      for (const field of ["total_amount", "paid_amount", "pending_amount"]) {
        assert.match(reason({ ...good(), [field]: value }), /malformed/, `${field}=${JSON.stringify(value)}`);
      }
    }
  });

  it("FIN-08 Saldo negativo, incluido cobrado mayor que el total con resta coherente", () => {
    assert.equal(reason({ ok: true, total_amount: "10.00", paid_amount: "15.00", pending_amount: "-5.00" }), "pending_malformed");
    assert.equal(reason({ ok: true, total_amount: "10.00", paid_amount: "15.00", pending_amount: "5.00" }), "pending_incoherent");
  });

  it("FIN-08 Importes incoherentes: diferencias de un céntimo y totales grandes sin pérdida", () => {
    assert.equal(reason({ ...good(), pending_amount: "102.84" }), "pending_incoherent");
    assert.equal(reason({ ...good(), pending_amount: "102.86" }), "pending_incoherent");
    assert.equal(reason({ ok: true, total_amount: "0.30", paid_amount: "0.10", pending_amount: "0.21" }), "pending_incoherent");
    assert.equal(validateReceiptAmounts({ ok: true, total_amount: "0.30", paid_amount: "0.10", pending_amount: "0.20" }).status, "ok");
    const big = { ok: true, total_amount: "999999999999999999.99", paid_amount: "0.01", pending_amount: "999999999999999999.98" };
    assert.equal(validateReceiptAmounts(big).status, "ok");
    assert.equal(reason({ ...big, pending_amount: "999999999999999999.99" }), "pending_incoherent");
  });

  it("FIN-05 Cobro anulado: usa paid_amount y pending_amount, no suma la lista de cobros", () => {
    const raw = {
      ...good(),
      payments: [
        { amount: "540.87", voided_at: null },
        { amount: "100.00", voided_at: "2026-11-17T10:00:00Z" },
      ],
    };
    assert.deepEqual(validateReceiptAmounts(raw), {
      status: "ok",
      amounts: { total: "643.72", paid: "540.87", pending: "102.85" },
    });
  });
});

describe("loadReceiptAmounts (FIN-05)", () => {
  it("calls order_collection_v1 with the order id on every call, without cache", async () => {
    const calls: Array<[string, unknown]> = [];
    let paid = "0.00";
    const supabase = {
      async rpc(name: string, args: unknown) {
        calls.push([name, args]);
        const pending = paid === "0.00" ? "643.72" : "102.85";
        return { data: { ok: true, total_amount: "643.72", paid_amount: paid, pending_amount: pending }, error: null };
      },
    };
    const first = await loadReceiptAmounts(supabase as never, ORDER_ID);
    paid = "540.87";
    const second = await loadReceiptAmounts(supabase as never, ORDER_ID);
    assert.deepEqual(calls, [
      ["order_collection_v1", { p_order_id: ORDER_ID }],
      ["order_collection_v1", { p_order_id: ORDER_ID }],
    ]);
    assert.deepEqual(first, { status: "ok", amounts: { total: "643.72", paid: "0.00", pending: "643.72" } });
    assert.deepEqual(second, { status: "ok", amounts: { total: "643.72", paid: "540.87", pending: "102.85" } });
  });

  it("FIN-07 turns an RPC error into unavailable, without leaking its message", async () => {
    const supabase = { rpc: async () => ({ data: null, error: { message: "secret /var/task" } }) };
    const result = await loadReceiptAmounts(supabase as never, ORDER_ID);
    assert.deepEqual(result, { status: "unavailable", reason: "rpc_error" });
  });
});
