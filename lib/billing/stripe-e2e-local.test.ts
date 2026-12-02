/**
 * add-stripe-e2e-test-mode · escenarios sin sandbox (matriz 3, 4, 6 y 7; tarea
 * 1.3). Ejecuta los handlers reales de las rutas con eventos firmados en local
 * con una clave de prueba ficticia: sin red, sin Stripe y sin base de datos.
 * La reserva del evento, el procesado y la creación de sesiones se sustituyen
 * por espías para comprobar que nada se escribe ni se llama cuando no toca.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import Stripe from "stripe";
import ts from "typescript";
import { NextRequest } from "next/server";

const root = path.resolve(import.meta.dirname, "../..");
const WEBHOOK_SECRET = "whsec_local_e2e_only";
const TENANT = { id: "11111111-1111-4111-8111-111111111111", name: "E2E", slug: "e2e" };

type Handler = (request: NextRequest) => Promise<Response>;

function loadRoute(relative: string, mocks: Record<string, unknown>): Handler {
  const filename = path.join(root, relative);
  const exports: Record<string, Handler> = {};
  const realRequire = createRequire(filename);
  const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(
    compiled,
    {
      exports,
      console: { ...console, error: () => {} },
      URL,
      require(id: string) {
        if (id in mocks) return mocks[id];
        return realRequire(id.startsWith("@/") ? path.join(root, id.slice(2)) : id);
      },
    },
    { filename }
  );
  return exports.POST;
}

// ---------------------------------------------------------------------------
// Webhook (escenarios 3 y 4)
// ---------------------------------------------------------------------------
function webhookHarness(claimOutcomes: string[]) {
  const stripe = new Stripe("sk_test_local_e2e_only");
  const calls = { claim: 0, process: 0, finalize: 0 };
  const outcomes = [...claimOutcomes];
  const route = loadRoute("app/api/webhooks/stripe/route.ts", {
    "@/lib/billing/stripe": { getStripe: () => stripe },
    "@/lib/billing/stripe-config": {
      assertStripeConfig: () => ({ ok: true, mode: "test", webhookSecret: WEBHOOK_SECRET }),
      stripeModeToLivemode: (mode: string) => mode === "live",
    },
    "@/lib/billing/webhook": {
      claimWebhookEvent: async () => {
        calls.claim += 1;
        const outcome = outcomes.shift() ?? "already_final";
        return outcome === "claimed"
          ? { outcome, attempt: calls.claim }
          : { outcome, status: "processed" };
      },
      processStripeEvent: async () => {
        calls.process += 1;
        return { status: "processed" };
      },
      finalizeWebhookEvent: async () => {
        calls.finalize += 1;
        return { outcome: "finalized" };
      },
      isRetryableWebhookFailure: () => false,
    },
  });

  function signed(event: Record<string, unknown>, secret = WEBHOOK_SECRET) {
    const payload = JSON.stringify(event);
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
    return new NextRequest("http://app.localhost/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": header, "content-type": "application/json" },
      body: payload,
    });
  }

  return { route, calls, signed };
}

function invoiceEvent(livemode: boolean) {
  return {
    id: "evt_local_e2e_1",
    object: "event",
    type: "invoice.payment_failed",
    livemode,
    created: Math.floor(Date.now() / 1000),
    api_version: "2025-01-01",
    data: { object: { id: "in_local_e2e_1", object: "invoice", livemode } },
  };
}

describe("Stripe E2E sin sandbox · webhook (escenarios 3 y 4)", () => {
  it("escenario 3: el mismo evento entregado dos veces se procesa una sola vez", async () => {
    const h = webhookHarness(["claimed", "already_final"]);
    const first = await h.route(h.signed(invoiceEvent(false)));
    const second = await h.route(h.signed(invoiceEvent(false)));
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { received: true, duplicate: true, status: "processed" });
    assert.equal(h.calls.process, 1);
    assert.equal(h.calls.finalize, 1);
  });

  it("escenario 3: con otro worker procesándolo no se confirma a Stripe (503)", async () => {
    const h = webhookHarness(["in_progress"]);
    const response = await h.route(h.signed(invoiceEvent(false)));
    assert.equal(response.status, 503);
    assert.equal(h.calls.process, 0);
  });

  it("escenario 4: firma inválida se rechaza antes de reservar o escribir", async () => {
    const h = webhookHarness(["claimed"]);
    const response = await h.route(h.signed(invoiceEvent(false), "whsec_wrong_secret"));
    assert.equal(response.status, 400);
    assert.equal(h.calls.claim, 0);
    assert.equal(h.calls.process, 0);
  });

  it("escenario 4: sin cabecera de firma se rechaza", async () => {
    const h = webhookHarness(["claimed"]);
    const response = await h.route(
      new NextRequest("http://app.localhost/api/webhooks/stripe", {
        method: "POST",
        body: JSON.stringify(invoiceEvent(false)),
      })
    );
    assert.equal(response.status, 400);
    assert.equal(h.calls.claim, 0);
  });

  it("escenario 4: un evento Live con STRIPE_MODE=test se rechaza antes de reservar", async () => {
    const h = webhookHarness(["claimed"]);
    const response = await h.route(h.signed(invoiceEvent(true)));
    assert.equal(response.status, 400);
    const body = (await response.json()) as { error: string };
    assert.equal(body.error, "stripe_mode_mismatch");
    assert.equal(h.calls.claim, 0);
    assert.equal(h.calls.process, 0);
  });
});

// ---------------------------------------------------------------------------
// Checkout y portal (escenarios 5, 6 y 7; tarea 1.3)
// ---------------------------------------------------------------------------
class FakeCheckoutError extends Error {}
class CheckoutConflictError extends FakeCheckoutError {}

function billingHarness(role: string, options: { conflict?: boolean } = {}) {
  const calls = { checkout: 0, portal: 0, offer: 0 };
  const realParse = createRequire(__filename)(path.join(root, "lib/billing/checkout-parse.ts")) as {
    parseCheckoutRequest: (body: unknown) => unknown;
  };
  const context = {
    tenant: TENANT,
    user: { id: "22222222-2222-4222-8222-222222222222", email: "owner@e2e.test" },
    membership: { role, active: true },
  };
  const common = {
    "@/lib/tenant/current-context": { getCurrentContext: async () => context },
    "@/lib/billing/return-urls": { assertBillingReturnConfig: () => ({ ok: true }) },
    "@/lib/billing/stripe-config": {
      assertStripeConfig: () => ({ ok: true, mode: "test", webhookSecret: WEBHOOK_SECRET }),
      stripeModeToLivemode: (mode: string) => mode === "live",
    },
  };
  const checkoutModule = {
    CHECKOUT_PROCESSING_CODE: "checkout_processing",
    CURRENT_SUBSCRIPTION_EXISTS_CODE: "current_subscription_exists",
    INTERNAL_SUBSCRIPTION_CURRENT_CODE: "internal_subscription_current",
    SUBSCRIPTION_PENDING_RECONCILIATION_CODE: "subscription_pending_reconciliation",
    CheckoutConflictError,
    CheckoutInternalSubscriptionError: class extends FakeCheckoutError {},
    CheckoutPendingReconciliationError: class extends FakeCheckoutError {},
    CheckoutProcessingError: class extends FakeCheckoutError {},
    CheckoutTransientError: class extends FakeCheckoutError {},
    CheckoutOfferUnavailableError: class extends FakeCheckoutError {},
    parseCheckoutRequest: realParse.parseCheckoutRequest,
    createCheckoutSessionForTenant: async () => {
      calls.checkout += 1;
      if (options.conflict) throw new CheckoutConflictError("current");
      return { url: "https://checkout.stripe.test/s", sessionId: "cs_test_local" };
    },
    createPortalSessionForTenant: async () => {
      calls.portal += 1;
      return { url: "https://billing.stripe.test/p" };
    },
  };
  const checkout = loadRoute("app/api/billing/checkout-session/route.ts", {
    ...common,
    "@/lib/billing/checkout": checkoutModule,
    "@/lib/billing/offers": {
      OFFER_UNAVAILABLE_CODE: "offer_unavailable",
      acceptOfferForCheckout: async () => {
        calls.offer += 1;
        return { ok: false, code: "offer_unavailable" };
      },
    },
  });
  const portal = loadRoute("app/api/billing/portal-session/route.ts", {
    ...common,
    "@/lib/billing/checkout": checkoutModule,
  });
  const post = (url: string, body?: unknown) =>
    new NextRequest(`http://e2e.localhost${url}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { checkout, portal, calls, post };
}

describe("Stripe E2E sin sandbox · Checkout y portal (escenarios 5, 6 y 7)", () => {
  it("escenario 6 (tarea 1.3): ningún rol distinto de owner abre Checkout ni portal", async () => {
    for (const role of ["admin", "manager", "staff", "viewer"]) {
      const h = billingHarness(role);
      const checkout = await h.checkout(h.post("/api/billing/checkout-session", { plan_code: "basic", billing_interval: "month" }));
      const portal = await h.portal(h.post("/api/billing/portal-session"));
      assert.equal(checkout.status, 403, `checkout ${role}`);
      assert.equal(portal.status, 403, `portal ${role}`);
      assert.deepEqual(h.calls, { checkout: 0, portal: 0, offer: 0 }, role);
    }
  });

  it("escenario 6: el owner sí llega a Checkout y al portal", async () => {
    const h = billingHarness("owner");
    const checkout = await h.checkout(h.post("/api/billing/checkout-session", { plan_code: "basic", billing_interval: "month" }));
    const portal = await h.portal(h.post("/api/billing/portal-session"));
    assert.equal(checkout.status, 200);
    assert.equal(portal.status, 200);
    assert.deepEqual(h.calls, { checkout: 1, portal: 1, offer: 0 });
  });

  it("escenario 7: Pro sin oferta responde 403 offer_required sin crear sesión", async () => {
    const h = billingHarness("owner");
    const response = await h.checkout(h.post("/api/billing/checkout-session", { plan_code: "pro", billing_interval: "month" }));
    assert.equal(response.status, 403);
    const body = (await response.json()) as { code: string };
    assert.equal(body.code, "offer_required");
    assert.deepEqual(h.calls, { checkout: 0, portal: 0, offer: 0 });
  });

  it("escenario 5: con suscripción vigente el segundo Checkout responde 409 current_subscription_exists", async () => {
    const h = billingHarness("owner", { conflict: true });
    const response = await h.checkout(h.post("/api/billing/checkout-session", { plan_code: "basic", billing_interval: "month" }));
    assert.equal(response.status, 409);
    const body = (await response.json()) as { code: string };
    assert.equal(body.code, "current_subscription_exists");
  });

  it("MVP (BIL-22) y un intervalo no ofrecido se rechazan sin crear sesión", async () => {
    const h = billingHarness("owner");
    const mvp = await h.checkout(h.post("/api/billing/checkout-session", { plan_code: "mvp", billing_interval: "month" }));
    const yearly = await h.checkout(h.post("/api/billing/checkout-session", { plan_code: "basic", billing_interval: "year" }));
    assert.equal(mvp.status, 400);
    assert.equal(yearly.status, 400);
    assert.equal(h.calls.checkout, 0);
  });
});
