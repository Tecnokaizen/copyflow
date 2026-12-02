/**
 * Stripe E2E safety interlock (change add-stripe-e2e-test-mode, BIL-16).
 * Called before any network access: the suite only runs in Stripe test mode,
 * against the Staging target and the synthetic `e2e` tenant, and every Stripe
 * object it creates carries the synthetic marker.
 */
import { E2E_TENANT_SLUG, StagingGuardError, resolveStagingTarget, type StagingTarget } from "./guard";

/** Metadata stamped on every Stripe object the suite creates, so it can be found and removed. */
export const E2E_STRIPE_MARKER = { gestcopy_e2e: "1" } as const;

type Env = Record<string, string | undefined>;

export type StripeE2eConfig = {
  target: StagingTarget;
  secretKey: string;
  marker: typeof E2E_STRIPE_MARKER;
};

export function isSyntheticStripeObject(metadata: Record<string, string> | null | undefined): boolean {
  return metadata?.gestcopy_e2e === E2E_STRIPE_MARKER.gestcopy_e2e;
}

export function resolveStripeE2eConfig(env: Env): StripeE2eConfig {
  // Staging target first: it rejects Production hosts, databases and buckets.
  const target = resolveStagingTarget(env);

  const secretKey = env.STRIPE_E2E_SECRET_KEY?.trim();
  if (!secretKey) throw new StagingGuardError("STRIPE_E2E_SECRET_KEY is required");
  if (/_live_/i.test(secretKey)) throw new StagingGuardError("a live-mode Stripe key is never accepted");
  if (!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(secretKey)) {
    throw new StagingGuardError("STRIPE_E2E_SECRET_KEY must be a test-mode secret or restricted key");
  }

  // A live key in the ambient configuration is a misconfigured environment, even if unused here.
  for (const name of ["STRIPE_SECRET_KEY", "STRIPE_LIVE_SECRET_KEY"]) {
    if (/_live_/i.test(env[name] ?? "")) {
      throw new StagingGuardError(`${name} holds a live-mode key; refusing to run`);
    }
  }

  const tenantSlug = env.E2E_TENANT_SLUG?.trim() || E2E_TENANT_SLUG;
  if (tenantSlug !== E2E_TENANT_SLUG) {
    throw new StagingGuardError("the Stripe suite only runs on the synthetic e2e tenant");
  }

  return { target, secretKey, marker: E2E_STRIPE_MARKER };
}
