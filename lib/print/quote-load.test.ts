import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadHarness, rawQuote, rawVersion } from "./quote-print-fixture";

describe("quote control sheet uses the same current state as the editor", () => {
  const cases: Array<[Record<string, unknown>, Record<string, unknown> | null, string]> = [
    [{}, rawVersion({ state: "prepared", locked_at: "2026-12-10T10:00:00Z" }), "Preparado"],
    [{}, rawVersion({ state: "sent", locked_at: "2026-12-10T10:00:00Z", sent_at: "2026-12-10T11:00:00Z" }), "Enviado"],
    [{ status: { id: "s", code: "accepted", name: "Aceptado", color: null } }, rawVersion({ state: "prepared", locked_at: "2026-12-10T10:00:00Z" }), "Aceptado"],
    [{ converted_order_id: "order-1" }, rawVersion({ state: "sent", locked_at: "2026-12-10T10:00:00Z", sent_at: "2026-12-10T11:00:00Z" }), "Convertido en pedido"],
    [{}, null, "Borrador"],
  ];
  for (const [fields, version, expected] of cases) it(`prints ${expected} without changing state or disclosing notes`, async () => {
    const h = loadHarness({ quote: rawQuote(fields, version) });
    const result = await h.invoke();
    assert.equal(result.status, "ok");
    if (result.status !== "ok") return;
    assert.equal(result.model.details.find((f) => f.label === "Estado")?.value, expected);
    assert.equal(JSON.stringify(result.model).includes("nota interna privada"), false);
    assert.equal(JSON.stringify(result.model).includes("Responsable oculto"), false);
    for (const table of ["quotes", "quote_files", "tenant_settings"]) {
      assert.ok(h.calls.some((c) => c.table === table && c.method === "eq" && c.args[0] === "tenant_id" && c.args[1] === "tenant-a"), table);
    }
    assert.equal(h.calls.some((c) => ["insert", "update", "rpc"].includes(c.method)), false);
  });
  it("denies access before reading the quote", async () => {
    const h = loadHarness({ denied: true });
    assert.equal((await h.invoke()).status, "denied");
    assert.equal(h.calls.length, 0);
  });
});
