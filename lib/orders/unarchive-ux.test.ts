import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  archiveOrderPath,
  canShowUnarchiveAction,
  pendingBalanceConfirmCopy,
  pendingBalanceFromApiError,
  unarchiveOrderPath,
} from "./lifecycle-ux";

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("unarchive and balance-guard UX (ORD-03, ORD-07)", () => {
  it("confirmation is opt-in on the archive path", () => {
    assert.equal(archiveOrderPath(ID), `/api/orders/${ID}/archive`);
    assert.equal(
      archiveOrderPath(ID, true),
      `/api/orders/${ID}/archive?confirm_pending_balance=true`
    );
    assert.equal(unarchiveOrderPath(ID), `/api/orders/${ID}/unarchive`);
  });

  it("only owner and admin see Desarchivar, and only on archived orders", () => {
    const archived = "2026-12-01T10:00:00Z";
    for (const role of ["owner", "admin"]) {
      assert.equal(
        canShowUnarchiveAction({ role, canWrite: true, archived_at: archived }),
        true
      );
    }
    for (const role of ["manager", "staff", "viewer", null]) {
      assert.equal(
        canShowUnarchiveAction({ role, canWrite: true, archived_at: archived }),
        false
      );
    }
    assert.equal(
      canShowUnarchiveAction({ role: "admin", canWrite: true, archived_at: null }),
      false
    );
  });

  it("reads only the well-formed pending_balance 409", () => {
    const body = {
      error: "Order has an outstanding balance",
      code: "pending_balance",
      pending_balance: { total: 100, collected: 40, pending: 60 },
    };
    assert.deepEqual(pendingBalanceFromApiError(body), body.pending_balance);
    assert.equal(pendingBalanceFromApiError({ code: "ORDER_ARCHIVED" }), null);
    assert.equal(
      pendingBalanceFromApiError({ code: "pending_balance", pending_balance: { total: "1" } }),
      null
    );
    assert.equal(pendingBalanceFromApiError(null), null);
  });

  it("the balance dialog names total, collected and pending", () => {
    const copy = pendingBalanceConfirmCopy({ total: 100, collected: 40, pending: 60 });
    assert.match(copy.description, /60/);
    assert.match(copy.confirmLabel, /saldo pendiente/);
  });

  it("workspace wires both actions through the API, never the table", () => {
    const hook = readFileSync("components/orders/detail/use-order-workspace.ts", "utf8");
    const modules = readFileSync("components/orders/detail/order-detail-modules.tsx", "utf8");
    assert.match(hook, /unarchiveOrderPath/);
    assert.match(hook, /pendingBalanceFromApiError/);
    assert.match(modules, /canShowUnarchiveAction/);
    assert.equal(hook.includes('.from("orders").update'), false);
  });
});
