import { mapStripeSubscriptionStatus } from "@/lib/billing/stripe-status";

/**
 * Read-only subscription reconciliation (BIL-12).
 *
 * Pure comparison: the caller supplies what Stripe holds and what
 * `subscriptions` holds for ONE Stripe mode. Nothing here reads or writes
 * Stripe or the database, so a report can never change either side.
 */

export type StripeSubscriptionSnapshot = {
  id: string;
  /** Stripe's own `livemode` flag for the object. */
  livemode: boolean;
  status: string;
  /** Stripe price id of the first item, when known. */
  priceId: string | null;
  currentPeriodEnd: Date | null;
};

export type LocalSubscriptionSnapshot = {
  tenantId: string;
  /** `subscriptions.livemode` of the row. */
  livemode: boolean;
  providerSubscriptionId: string | null;
  status: string;
  planId: string | null;
  currentPeriodEnd: Date | null;
};

export type ReconciliationDifference =
  | { kind: "missing_locally"; providerSubscriptionId: string }
  | { kind: "missing_in_stripe"; providerSubscriptionId: string; tenantId: string }
  | {
      kind: "status_mismatch";
      providerSubscriptionId: string;
      tenantId: string;
      stripe: string;
      local: string;
    }
  | {
      kind: "plan_mismatch";
      providerSubscriptionId: string;
      tenantId: string;
      stripePlanId: string;
      localPlanId: string;
    }
  | {
      kind: "period_mismatch";
      providerSubscriptionId: string;
      tenantId: string;
      stripe: string;
      local: string;
    };

export type ReconciliationReport = {
  livemode: boolean;
  checked: number;
  differences: ReconciliationDifference[];
};

/**
 * Thrown when any input object belongs to a different Stripe mode than the one
 * being reconciled. Test and Live are never compared or mixed: the report fails
 * closed instead of silently crossing modes.
 */
export class ReconciliationModeError extends Error {
  constructor(
    readonly side: "stripe" | "local",
    readonly livemode: boolean
  ) {
    super(
      `reconciliation received a ${side} subscription from the ${
        livemode ? "live" : "test"
      } mode while reconciling the ${livemode ? "test" : "live"} mode`
    );
    this.name = "ReconciliationModeError";
  }
}

export function reconcileSubscriptions(input: {
  livemode: boolean;
  stripe: readonly StripeSubscriptionSnapshot[];
  local: readonly LocalSubscriptionSnapshot[];
  /** Stripe price id → plan id, from `billing_prices` of the same mode. */
  priceToPlan: Readonly<Record<string, string>>;
}): ReconciliationReport {
  for (const remote of input.stripe) {
    if (remote.livemode !== input.livemode) {
      throw new ReconciliationModeError("stripe", remote.livemode);
    }
  }
  for (const row of input.local) {
    if (row.livemode !== input.livemode) {
      throw new ReconciliationModeError("local", row.livemode);
    }
  }

  const localByProviderId = new Map<string, LocalSubscriptionSnapshot>();
  for (const row of input.local) {
    if (row.providerSubscriptionId) {
      localByProviderId.set(row.providerSubscriptionId, row);
    }
  }

  const differences: ReconciliationDifference[] = [];
  const seen = new Set<string>();

  for (const remote of input.stripe) {
    seen.add(remote.id);
    const local = localByProviderId.get(remote.id);

    if (!local) {
      differences.push({ kind: "missing_locally", providerSubscriptionId: remote.id });
      continue;
    }

    const expectedStatus = mapStripeSubscriptionStatus(remote.status) ?? remote.status;
    if (expectedStatus !== local.status) {
      differences.push({
        kind: "status_mismatch",
        providerSubscriptionId: remote.id,
        tenantId: local.tenantId,
        stripe: expectedStatus,
        local: local.status,
      });
    }

    const stripePlanId = remote.priceId ? input.priceToPlan[remote.priceId] : undefined;
    if (stripePlanId && local.planId && stripePlanId !== local.planId) {
      differences.push({
        kind: "plan_mismatch",
        providerSubscriptionId: remote.id,
        tenantId: local.tenantId,
        stripePlanId,
        localPlanId: local.planId,
      });
    }

    if (
      remote.currentPeriodEnd &&
      local.currentPeriodEnd &&
      remote.currentPeriodEnd.getTime() !== local.currentPeriodEnd.getTime()
    ) {
      differences.push({
        kind: "period_mismatch",
        providerSubscriptionId: remote.id,
        tenantId: local.tenantId,
        stripe: remote.currentPeriodEnd.toISOString(),
        local: local.currentPeriodEnd.toISOString(),
      });
    }
  }

  for (const [providerId, row] of localByProviderId) {
    if (!seen.has(providerId)) {
      differences.push({
        kind: "missing_in_stripe",
        providerSubscriptionId: providerId,
        tenantId: row.tenantId,
      });
    }
  }

  return {
    livemode: input.livemode,
    checked: input.stripe.length + differences.filter((d) => d.kind === "missing_in_stripe").length,
    differences,
  };
}
