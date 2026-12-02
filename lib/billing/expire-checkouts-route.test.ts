import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { runExpireCheckouts, type ExpireCheckoutsDeps } from "./expire-checkouts-route";

const root = path.join(import.meta.dirname, "../..");
const routeSource = readFileSync(path.join(root, "app/api/internal/billing/expire-checkouts/route.ts"), "utf8");

function makeDeps(overrides: Partial<ExpireCheckoutsDeps> = {}) {
  const calls: Array<{ fn: string; args: unknown }> = [];
  const deps: ExpireCheckoutsDeps = {
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      return { data: { expired: 3, pending_threshold_days: 30, pending_billing_over_threshold: 1 }, error: null };
    },
    log: () => {},
    ...overrides,
  };
  return { deps, calls };
}

describe("expire-checkouts job (ONB-05, ONB-06)", () => {
  it("calls the service function once and returns the summary", async () => {
    const { deps, calls } = makeDeps();
    const response = await runExpireCheckouts(deps);
    assert.equal(response.status, 200);
    assert.deepEqual(calls, [
      { fn: "expire_abandoned_checkout_attempts_v1", args: { p_limit: 200, p_pending_days: 30 } },
    ]);
    assert.deepEqual(response.body, {
      ok: true,
      expired: 3,
      pending_threshold_days: 30,
      pending_billing_over_threshold: 1,
    });
  });

  it("reports a database error without leaking its message", async () => {
    const { deps } = makeDeps({ rpc: async () => ({ data: null, error: { message: "secret detail" } }) });
    const response = await runExpireCheckouts(deps);
    assert.equal(response.status, 500);
    assert.doesNotMatch(JSON.stringify(response.body), /secret detail/);
  });
});

describe("expire-checkouts route authentication (ONB-05)", () => {
  it("authenticates with a timing-safe CRON_SECRET before any privileged access", () => {
    const secret = routeSource.indexOf("requireCronSecret()");
    const reject = routeSource.indexOf('{ error: "Unauthorized" }, { status: 401 }');
    const admin = routeSource.indexOf("createAdminClient()");
    assert.match(routeSource, /timingSafeEqual/);
    assert.match(routeSource, /value\.length < 32/);
    assert.match(routeSource, /if \(!authorized\(request, cronSecret\)\)/);
    assert.ok(secret > -1 && reject > secret && admin > reject);
  });

  it("fails closed without a configured secret and exports GET only", () => {
    assert.match(routeSource, /Expiry job is not configured/);
    assert.deepEqual(routeSource.match(/export async function (\w+)/g), ["export async function GET"]);
  });

  it("never calls Stripe and never reads the request host", () => {
    assert.doesNotMatch(routeSource, /stripe/i);
    assert.doesNotMatch(routeSource, /x-forwarded-host|headers\.get\(["']host["']\)/i);
  });
});
