import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  isEnforcedRestriction,
  needsBillingNotice,
  parseBillingAccess,
  type BillingAccess,
} from "./access-state";
import {
  BILLING_RESTRICTED_CODE,
  billingRestrictedResponse,
  isOperationalApiMutation,
  needsBillingAccessCheck,
  shouldBlockMutation,
} from "./guard";
import {
  buildDunningNoticeEmail,
  dispatchDunningNotice,
  parseDunningClaim,
  runRestrictionNotices,
  webhookNoticeFor,
  type DunningClaim,
  type DunningNoticeDeps,
  type DunningNoticeKind,
} from "./notices";

function access(overrides: Partial<BillingAccess> = {}): BillingAccess {
  return {
    state: "normal",
    reason: "active",
    enforced: false,
    subscriptionId: "sub-1",
    status: "active",
    pastDueSince: null,
    graceEndsAt: null,
    graceDays: 7,
    ...overrides,
  };
}

describe("billing access state (BIL-17)", () => {
  it("parses the database answer", () => {
    const parsed = parseBillingAccess({
      state: "grace",
      reason: "past_due",
      enforced: false,
      subscription_id: "s",
      status: "past_due",
      past_due_since: "2026-12-01T10:00:00Z",
      grace_ends_at: "2026-12-08T10:00:00Z",
      grace_days: 7,
    });
    assert.deepEqual(parsed, {
      state: "grace",
      reason: "past_due",
      enforced: false,
      subscriptionId: "s",
      status: "past_due",
      pastDueSince: "2026-12-01T10:00:00Z",
      graceEndsAt: "2026-12-08T10:00:00Z",
      graceDays: 7,
    });
  });

  it("rejects malformed answers and NULL (no membership)", () => {
    assert.equal(parseBillingAccess(null), null);
    assert.equal(parseBillingAccess({ state: "blocked", reason: "x" }), null);
    assert.equal(parseBillingAccess({ state: "normal" }), null);
    assert.equal(parseBillingAccess([]), null);
  });

  it("enforced only counts with the flag on", () => {
    assert.equal(isEnforcedRestriction(access({ state: "restricted", enforced: false })), false);
    assert.equal(isEnforcedRestriction(access({ state: "restricted", enforced: true })), true);
    assert.equal(isEnforcedRestriction(access({ state: "grace", enforced: true })), false);
    assert.equal(isEnforcedRestriction(null), false);
    assert.equal(needsBillingNotice(access({ state: "grace", enforced: true })), true);
    assert.equal(needsBillingNotice(access({ state: "grace", enforced: false })), false);
  });
});

describe("restricted mode gate (BIL-11, task 4.8)", () => {
  const restricted = access({ state: "restricted", reason: "grace_expired", enforced: true });

  it("with the flag off nothing is blocked", () => {
    const off = access({ state: "restricted", reason: "grace_expired", enforced: false });
    for (const path of ["/api/orders", "/api/clients/1", "/api/quotes"]) {
      assert.equal(shouldBlockMutation(off, "POST", path), false, path);
    }
  });

  it("with the flag on, operational mutations are blocked", () => {
    for (const [method, path] of [
      ["POST", "/api/orders"],
      ["PATCH", "/api/orders/123"],
      ["DELETE", "/api/clients/1"],
      ["PUT", "/api/settings/branding"],
      ["POST", "/api/imports/clients"],
      ["POST", "/api/files/upload"],
    ] as const) {
      assert.equal(shouldBlockMutation(restricted, method, path), true, `${method} ${path}`);
    }
  });

  it("reads, billing, recovery, session and Kiosk stay open", () => {
    for (const [method, path] of [
      ["GET", "/api/orders"],
      ["HEAD", "/api/orders"],
      ["GET", "/api/orders/1/receipt"],
      ["POST", "/api/billing/checkout-session"],
      ["POST", "/api/billing/portal-session"],
      ["POST", "/api/webhooks/stripe"],
      ["GET", "/api/internal/files/cleanup"],
      ["POST", "/api/onboarding"],
      ["POST", "/api/onboarding/status"],
      ["POST", "/api/invitations/accept"],
      ["PATCH", "/api/me"],
      ["POST", "/api/kiosk/orders"],
    ] as const) {
      assert.equal(shouldBlockMutation(restricted, method, path), false, `${method} ${path}`);
    }
  });

  it("prefixes match whole segments", () => {
    assert.equal(isOperationalApiMutation("POST", "/api/meetings"), true);
    assert.equal(isOperationalApiMutation("POST", "/api/onboardingx"), true);
    assert.equal(isOperationalApiMutation("POST", "/orders"), false);
  });

  it("the proxy only reads the state for operational mutations", () => {
    assert.equal(needsBillingAccessCheck("GET", "/api/orders"), false);
    assert.equal(needsBillingAccessCheck("POST", "/api/billing/checkout-session"), false);
    assert.equal(needsBillingAccessCheck("post", "/api/orders"), true);
  });

  it("answers 402 with a stable code", async () => {
    const response = billingRestrictedResponse();
    assert.equal(response.status, 402);
    const body = (await response.json()) as { error: string };
    assert.equal(body.error, BILLING_RESTRICTED_CODE);
  });
});

type Call = { kind: string; args: unknown[] };

function fakeDeps(claims: DunningClaim[], sendOk = true) {
  const calls: Call[] = [];
  const queue = [...claims];
  const deps: DunningNoticeDeps & { listDue(limit: number): Promise<string[]> } = {
    async claim(subscriptionId, kind) {
      calls.push({ kind: "claim", args: [subscriptionId, kind] });
      return queue.shift() ?? { claimed: false, reason: "already_claimed" };
    },
    async finish(id, result) {
      calls.push({ kind: "finish", args: [id, result] });
    },
    async tenantName() {
      return "Copistería Uno";
    },
    async send(input) {
      calls.push({ kind: "send", args: [input] });
      return sendOk ? { ok: true, providerMessageId: "msg-1" } : { ok: false, error: "provider down" };
    },
    async listDue() {
      return ["sub-a", "sub-b"];
    },
  };
  return { deps, calls };
}

function claimed(kind: DunningNoticeKind, id = "n-1"): DunningClaim {
  return {
    claimed: true,
    notificationId: id,
    tenantId: "t-1",
    subscriptionId: "sub-1",
    kind,
    episodeStartedAt: "2026-12-01T10:00:00Z",
    graceEndsAt: "2026-12-08T10:00:00Z",
    recipients: ["owner@example.test"],
  };
}

describe("dunning notices (BIL-18)", () => {
  it("4.13 the impago notice is sent once and recorded", async () => {
    const { deps, calls } = fakeDeps([claimed("payment_failed")]);
    const result = await dispatchDunningNotice(deps, "sub-1", "payment_failed");
    assert.deepEqual(result, { outcome: "sent", kind: "payment_failed" });
    assert.equal(calls.filter((c) => c.kind === "send").length, 1);
    const finish = calls.find((c) => c.kind === "finish");
    assert.deepEqual(finish?.args, ["n-1", { sent: true, providerMessageId: "msg-1" }]);
  });

  it("4.14 a repeated claim sends nothing", async () => {
    const { deps, calls } = fakeDeps([{ claimed: false, reason: "already_claimed" }]);
    const result = await dispatchDunningNotice(deps, "sub-1", "payment_failed");
    assert.deepEqual(result, { outcome: "skipped", reason: "already_claimed" });
    assert.equal(calls.some((c) => c.kind === "send"), false);
  });

  it("enforcement off: nothing is sent", async () => {
    const { deps, calls } = fakeDeps([{ claimed: false, reason: "enforcement_off" }]);
    const result = await dispatchDunningNotice(deps, "sub-1", "payment_failed");
    assert.equal(result.outcome, "skipped");
    assert.equal(calls.some((c) => c.kind === "send"), false);
  });

  it("a provider failure is recorded as failed for a later retry", async () => {
    const { deps, calls } = fakeDeps([claimed("payment_failed")], false);
    const result = await dispatchDunningNotice(deps, "sub-1", "payment_failed");
    assert.deepEqual(result, { outcome: "failed", error: "provider down" });
    assert.deepEqual(calls.find((c) => c.kind === "finish")?.args, ["n-1", { sent: false, error: "provider down" }]);
  });

  it("no owner email: recorded as failed, nothing sent", async () => {
    const { deps, calls } = fakeDeps([{ ...claimed("payment_failed"), recipients: [] } as DunningClaim]);
    const result = await dispatchDunningNotice(deps, "sub-1", "payment_failed");
    assert.equal(result.outcome, "failed");
    assert.equal(calls.some((c) => c.kind === "send"), false);
  });

  it("4.15 the restriction notice states the restriction date", () => {
    const email = buildDunningNoticeEmail({
      kind: "restriction_imminent",
      tenantName: "Copistería <Uno>",
      graceEndsAt: "2026-12-08T10:00:00Z",
    });
    assert.match(email.text, /8 de diciembre de 2026/);
    assert.match(email.text, /modo lectura/);
    assert.match(email.html, /Copistería &lt;Uno&gt;/);
    assert.doesNotMatch(email.html, /<Uno>/);
  });

  it("4.15 the daily job sends one restriction notice per due subscription", async () => {
    const { deps } = fakeDeps([claimed("restriction_imminent", "n-a"), { claimed: false, reason: "already_claimed" }]);
    const summary = await runRestrictionNotices(deps);
    assert.deepEqual(summary, { due: 2, sent: 1, skipped: 1, failed: 0 });
  });

  it("4.16 the webhook asks for service restored only on recovery", () => {
    assert.equal(webhookNoticeFor(access({ enforced: true, status: "active" })), "service_restored");
    assert.equal(webhookNoticeFor(access({ enforced: true, status: "past_due", state: "grace" })), "payment_failed");
    assert.equal(webhookNoticeFor(access({ enforced: true, status: "unpaid", state: "restricted" })), "payment_failed");
    assert.equal(webhookNoticeFor(access({ enforced: true, status: "canceled", state: "restricted" })), null);
    assert.equal(webhookNoticeFor(access({ enforced: false, status: "past_due" })), null);
    assert.equal(webhookNoticeFor(access({ enforced: true, subscriptionId: null })), null);
  });

  it("parses claims defensively", () => {
    assert.deepEqual(parseDunningClaim(null), { claimed: false, reason: "invalid_response" });
    assert.deepEqual(parseDunningClaim({ claimed: false, reason: "not_in_episode" }), {
      claimed: false,
      reason: "not_in_episode",
    });
    assert.deepEqual(parseDunningClaim({ claimed: true, kind: "other" }), {
      claimed: false,
      reason: "invalid_response",
    });
    const parsed = parseDunningClaim({
      claimed: true,
      notification_id: "n",
      tenant_id: "t",
      subscription_id: "s",
      kind: "service_restored",
      episode_started_at: "2026-12-01T10:00:00Z",
      grace_ends_at: null,
      recipients: ["a@b.test", 3, "nope"],
    });
    assert.equal(parsed.claimed, true);
    assert.deepEqual(parsed.claimed && parsed.recipients, ["a@b.test"]);
  });
});
