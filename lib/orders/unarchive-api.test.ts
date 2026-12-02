import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { executeUnarchiveOrder, unarchiveOrderRpcArgs } from "./unarchive-api";

const TENANT = { id: "22222222-2222-4222-8222-222222222222", slug: "demo" };
const ORDER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const context = { tenant: TENANT, user: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" } };

describe("unarchiveOrderRpcArgs (ORD-07)", () => {
  it("binds the order and the context tenant only", () => {
    assert.deepEqual(unarchiveOrderRpcArgs(ORDER_ID, TENANT.id), {
      p_order_id: ORDER_ID,
      p_tenant_id: TENANT.id,
    });
  });
});

describe("executeUnarchiveOrder (ORD-07)", () => {
  it("answers 403 without context and never calls the RPC", async () => {
    const result = await executeUnarchiveOrder({
      orderId: ORDER_ID,
      context: null,
      unarchiveOrder: async () => {
        throw new Error("rpc must not run");
      },
    });
    assert.equal(result.status, 403);
  });

  it("returns the order and replay on success", async () => {
    const result = await executeUnarchiveOrder({
      orderId: ORDER_ID,
      context,
      unarchiveOrder: async () => ({ data: { order: { id: ORDER_ID }, replay: false }, error: null }),
    });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { ok: true, tenant: "demo", order: { id: ORDER_ID }, replay: false });
  });

  it("reports a replay when the order was not archived", async () => {
    const result = await executeUnarchiveOrder({
      orderId: ORDER_ID,
      context,
      unarchiveOrder: async () => ({ data: { order: { id: ORDER_ID }, replay: true }, error: null }),
    });
    assert.equal((result.body as { replay: boolean }).replay, true);
  });

  it("maps a role without permission (42501) to 403", async () => {
    const result = await executeUnarchiveOrder({
      orderId: ORDER_ID,
      context,
      unarchiveOrder: async () => ({ data: null, error: { code: "42501", message: "tenant access denied" } }),
    });
    assert.equal(result.status, 403);
  });

  it("maps a missing order to 404", async () => {
    const result = await executeUnarchiveOrder({
      orderId: ORDER_ID,
      context,
      unarchiveOrder: async () => ({ data: null, error: { code: "P0002", message: "order not found" } }),
    });
    assert.equal(result.status, 404);
  });
});

describe("unarchive route contract (ORD-07)", () => {
  const route = readFileSync(path.join(process.cwd(), "app/api/orders/[id]/unarchive/route.ts"), "utf8");

  it("uses unarchive_order_v1 with the session context, no direct write or service role", () => {
    assert.match(route, /rpc\(\s*["']unarchive_order_v1["']/);
    assert.match(route, /getCurrentContext\(\)/);
    assert.equal(route.includes('.from("orders")'), false);
    assert.equal(route.includes("createAdminClient"), false);
    assert.equal(route.includes("request.json"), false);
    assert.equal(route.includes("p_tenant_id:"), false);
  });
});
