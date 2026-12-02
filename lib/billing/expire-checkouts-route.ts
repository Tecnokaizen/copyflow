export const EXPIRE_CHECKOUTS_LIMIT = 200;
/** Retention of abandoned pending_billing tenants (D-12, SDD-038): 30 days, no automatic deletion. */
export const PENDING_BILLING_THRESHOLD_DAYS = 30;

type RpcResult = { data: unknown; error: { message: string } | null };

export type ExpireCheckoutsDeps = {
  rpc: (
    fn: "expire_abandoned_checkout_attempts_v1",
    args: { p_limit: number; p_pending_days: number }
  ) => PromiseLike<RpcResult>;
  log: (message: string, details: Record<string, unknown>) => void;
};

export type ExpireCheckoutsResponse = { status: number; body: Record<string, unknown> };

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * ONB-05 / ONB-06. Runs only after the route has authenticated the cron caller.
 * Never calls Stripe: it aligns local attempt state and reports pending tenants.
 */
export async function runExpireCheckouts(deps: ExpireCheckoutsDeps): Promise<ExpireCheckoutsResponse> {
  const { data, error } = await deps.rpc("expire_abandoned_checkout_attempts_v1", {
    p_limit: EXPIRE_CHECKOUTS_LIMIT,
    p_pending_days: PENDING_BILLING_THRESHOLD_DAYS,
  });

  if (error) {
    deps.log("expiry failed", { message: error.message });
    return { status: 500, body: { error: "Could not expire checkout attempts" } };
  }

  const summary = (data ?? {}) as Record<string, unknown>;
  return {
    status: 200,
    body: {
      ok: true,
      expired: count(summary.expired),
      pending_threshold_days: count(summary.pending_threshold_days),
      pending_billing_over_threshold: count(summary.pending_billing_over_threshold),
    },
  };
}
