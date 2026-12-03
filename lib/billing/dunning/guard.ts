/**
 * Restricted mode gate for API mutations (BIL-11, D-2). Pure decision; the
 * proxy supplies the access state. Reads (GET, HEAD, OPTIONS) are never
 * blocked: a restricted tenant keeps read access and authorized export.
 */

import { isEnforcedRestriction, type BillingAccess } from "./access-state";

export const BILLING_RESTRICTED_CODE = "billing_restricted";

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Mutations a restricted tenant keeps: billing and recovery of the service,
 * session and invitations, platform callbacks, and Kiosk (gated in the
 * database with its own «no disponible» answer, BIL-19).
 */
export const RESTRICTED_MODE_ALLOWED_PREFIXES = [
  "/api/billing/",
  "/api/webhooks/",
  "/api/internal/",
  "/api/onboarding",
  "/api/invitations/",
  "/api/me",
  "/api/kiosk/",
] as const;

export function isMutationMethod(method: string): boolean {
  return MUTATION_METHODS.has(method.toUpperCase());
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  if (prefix.endsWith("/")) {
    return pathname.startsWith(prefix);
  }
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** True for API mutations that restricted mode blocks. */
export function isOperationalApiMutation(method: string, pathname: string): boolean {
  if (!pathname.startsWith("/api/") || !isMutationMethod(method)) {
    return false;
  }
  return !RESTRICTED_MODE_ALLOWED_PREFIXES.some((prefix) =>
    matchesPrefix(pathname, prefix)
  );
}

/** Whether the proxy must read the access state for this request at all. */
export function needsBillingAccessCheck(method: string, pathname: string): boolean {
  return isOperationalApiMutation(method, pathname);
}

export function shouldBlockMutation(
  access: BillingAccess | null,
  method: string,
  pathname: string
): boolean {
  return isOperationalApiMutation(method, pathname) && isEnforcedRestriction(access);
}

export function billingRestrictedBody() {
  return {
    error: BILLING_RESTRICTED_CODE,
    message:
      "La suscripción tiene un pago pendiente. Puedes consultar tus datos y regularizar el pago desde Facturación.",
  };
}

/** 402 Payment Required: the tenant can read but not create or edit. */
export function billingRestrictedResponse(): Response {
  return new Response(JSON.stringify(billingRestrictedBody()), {
    status: 402,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}
