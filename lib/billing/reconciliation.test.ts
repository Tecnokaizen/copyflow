import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  ReconciliationModeError,
  reconcileSubscriptions,
  type LocalSubscriptionSnapshot,
  type StripeSubscriptionSnapshot,
} from "./reconciliation";

const END = new Date("2026-12-31T00:00:00Z");

function remote(over: Partial<StripeSubscriptionSnapshot> = {}): StripeSubscriptionSnapshot {
  return { id: "sub_1", livemode: false, status: "active", priceId: "price_pro", currentPeriodEnd: END, ...over };
}
function local(over: Partial<LocalSubscriptionSnapshot> = {}): LocalSubscriptionSnapshot {
  return {
    tenantId: "t1",
    livemode: false,
    providerSubscriptionId: "sub_1",
    status: "active",
    planId: "plan_pro",
    currentPeriodEnd: END,
    ...over,
  };
}
const PRICES = { price_pro: "plan_pro", price_basic: "plan_basic" };
const run = (stripe: StripeSubscriptionSnapshot[], rows: LocalSubscriptionSnapshot[]) =>
  reconcileSubscriptions({ livemode: false, stripe, local: rows, priceToPlan: PRICES });

describe("subscription reconciliation (BIL-12)", () => {
  it("reports nothing when both sides agree", () => {
    const report = run([remote()], [local()]);
    assert.deepEqual(report.differences, []);
    assert.equal(report.checked, 1);
    assert.equal(report.livemode, false);
  });

  it("reports a canceled Stripe subscription whose row is active", () => {
    const report = run([remote({ status: "canceled" })], [local()]);
    assert.deepEqual(report.differences, [
      {
        kind: "status_mismatch",
        providerSubscriptionId: "sub_1",
        tenantId: "t1",
        stripe: "canceled",
        local: "active",
      },
    ]);
  });

  it("maps incomplete_expired to canceled before comparing", () => {
    const report = run([remote({ status: "incomplete_expired" })], [local({ status: "canceled" })]);
    assert.deepEqual(report.differences, []);
  });

  it("reports a subscription held only by Stripe as missing locally", () => {
    const report = run([remote({ id: "sub_9" })], []);
    assert.deepEqual(report.differences, [
      { kind: "missing_locally", providerSubscriptionId: "sub_9" },
    ]);
  });

  it("reports a local row Stripe does not hold as missing in Stripe", () => {
    const report = run([], [local()]);
    assert.deepEqual(report.differences, [
      { kind: "missing_in_stripe", providerSubscriptionId: "sub_1", tenantId: "t1" },
    ]);
    assert.equal(report.checked, 1);
  });

  it("reports a plan and a period difference", () => {
    const report = run(
      [remote({ priceId: "price_basic", currentPeriodEnd: new Date("2027-01-31T00:00:00Z") })],
      [local()]
    );
    assert.deepEqual(
      report.differences.map((d) => d.kind),
      ["plan_mismatch", "period_mismatch"]
    );
  });

  it("refuses Live objects while reconciling Test, and the reverse", () => {
    assert.throws(
      () => run([remote({ livemode: true })], [local()]),
      (error: unknown) => error instanceof ReconciliationModeError && error.side === "stripe"
    );
    assert.throws(
      () => run([remote()], [local({ livemode: true })]),
      (error: unknown) => error instanceof ReconciliationModeError && error.side === "local"
    );
    assert.throws(
      () =>
        reconcileSubscriptions({
          livemode: true,
          stripe: [remote()],
          local: [],
          priceToPlan: PRICES,
        }),
      ReconciliationModeError
    );
  });

  it("a Live subscription id present only in the other mode is never matched", () => {
    // Same provider id in both modes would be a mode mix: it throws, never pairs.
    assert.throws(
      () => run([remote()], [local({ livemode: true })]),
      ReconciliationModeError
    );
  });

  it("ignores local rows without a provider subscription id", () => {
    const report = run([], [local({ providerSubscriptionId: null })]);
    assert.deepEqual(report.differences, []);
  });

  it("never mutates its inputs and the module has no write path", () => {
    const stripe = [remote({ status: "canceled" })];
    const rows = [local()];
    const before = JSON.stringify({ stripe, rows });
    run(stripe, rows);
    assert.equal(JSON.stringify({ stripe, rows }), before);

    const source = readFileSync("lib/billing/reconciliation.ts", "utf8");
    assert.equal(/\.(insert|update|upsert|delete)\(|stripe\.\w+\.(create|update|cancel)/.test(source), false);
    assert.equal(/from\s+["']@\/lib\/supabase|from\s+["']stripe["']/.test(source), false);
  });
});
