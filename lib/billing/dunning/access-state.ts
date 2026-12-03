/**
 * Billing access state (BIL-11, BIL-17). Pure: parses the result of
 * `resolve_tenant_billing_access_v1`. The transition table itself lives in the
 * database (`billing_private.billing_access_state_v1`); this module never
 * recomputes it, so there is a single source of truth.
 */

export const BILLING_ACCESS_STATES = ["normal", "grace", "restricted"] as const;
export type BillingAccessStateName = (typeof BILLING_ACCESS_STATES)[number];

export type BillingAccess = {
  state: BillingAccessStateName;
  reason: string;
  /** enforcement_enabled in billing_private.dunning_settings. */
  enforced: boolean;
  subscriptionId: string | null;
  status: string | null;
  pastDueSince: string | null;
  graceEndsAt: string | null;
  graceDays: number | null;
};

export type BillingAccessRead =
  | { status: "ok"; access: BillingAccess }
  | { status: "unavailable" };

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isStateName(value: unknown): value is BillingAccessStateName {
  return (
    typeof value === "string" &&
    (BILLING_ACCESS_STATES as readonly string[]).includes(value)
  );
}

/** Returns null for anything that is not a well-formed access state. */
export function parseBillingAccess(raw: unknown): BillingAccess | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (!isStateName(record.state) || typeof record.reason !== "string") {
    return null;
  }
  const graceDays =
    typeof record.grace_days === "number" && Number.isFinite(record.grace_days)
      ? record.grace_days
      : null;
  return {
    state: record.state,
    reason: record.reason,
    enforced: record.enforced === true,
    subscriptionId: stringOrNull(record.subscription_id),
    status: stringOrNull(record.status),
    pastDueSince: stringOrNull(record.past_due_since),
    graceEndsAt: stringOrNull(record.grace_ends_at),
    graceDays,
  };
}

/** True only when the flag is on and the tenant is restricted. */
export function isEnforcedRestriction(access: BillingAccess | null): boolean {
  return access !== null && access.enforced && access.state === "restricted";
}

/** States that must show a notice in the internal UI (task 3.6). */
export function needsBillingNotice(access: BillingAccess | null): boolean {
  return (
    access !== null &&
    access.enforced &&
    (access.state === "grace" || access.state === "restricted")
  );
}
