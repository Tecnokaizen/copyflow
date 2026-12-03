/**
 * Global order search E2E (ORD-09…ORD-14, add-global-order-search task 5.1).
 *
 * The cross-tenant negative control is mandatory: the flow only passes after the
 * search for an order that exists in another Staging tenant returned nothing. A
 * miss for a reference that does not exist proves nothing, so the fixture is
 * pinned here (verified by SQL on Staging) instead of being optional operator input.
 */
import { E2E_TENANT_SLUG } from "./guard";

export type ForeignOrderFixture = {
  tenantSlug: string;
  orderId: string;
  reference: string;
  title: string;
};

/** DEMO-0001 in the Staging `demo` tenant: synthetic validation order, verified 03/12/2026. */
export const STAGING_FOREIGN_ORDER: ForeignOrderFixture = {
  tenantSlug: "demo",
  orderId: "e05d5aaa-8bc5-4cb4-a3f8-90db422c4850",
  reference: "DEMO-0001",
  title: "Pedido de prueba - Validación Staging.",
};

export class ForeignOrderFixtureError extends Error {
  constructor(message: string) {
    super(`E2E foreign order fixture: ${message}`);
    this.name = "ForeignOrderFixtureError";
  }
}

export function resolveForeignOrderFixture(fixture: ForeignOrderFixture = STAGING_FOREIGN_ORDER): ForeignOrderFixture {
  if (fixture.tenantSlug === E2E_TENANT_SLUG) {
    throw new ForeignOrderFixtureError(`the fixture must belong to a tenant other than ${E2E_TENANT_SLUG}`);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(fixture.orderId)) {
    throw new ForeignOrderFixtureError("the order ID must be a lowercase UUID");
  }
  if (!fixture.reference || !fixture.title) throw new ForeignOrderFixtureError("reference and title are required");
  return fixture;
}

/** A foreign miss is an empty result list that does not echo the foreign order. */
export function isOpaqueSearchMiss(
  body: unknown,
  fixture: Pick<ForeignOrderFixture, "orderId" | "reference" | "title">
): boolean {
  if (!body || typeof body !== "object") return false;
  const results = (body as { results?: unknown }).results;
  if (!Array.isArray(results) || results.length !== 0) return false;
  const text = JSON.stringify(body);
  return !text.includes(fixture.orderId) && !text.includes(fixture.reference) && !text.includes(fixture.title);
}

/** Phone with the spacing the client form stores and the same number typed with +34. */
export function syntheticPhone(now: number = Date.now()): { stored: string; international: string } {
  const digits = `9${String(now).slice(-8)}`;
  return {
    stored: `${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7)}`,
    international: `+34 ${digits}`,
  };
}

/** The numeric part of `E2E-0123` (what a user types to find an order by number). */
export function referenceNumber(reference: string): string {
  const match = /-(\d+)$/.exec(reference);
  if (!match) throw new Error(`unexpected reference ${reference}`);
  return match[1];
}

/** A run that skipped the negative control is never reported as passed. */
export function assertSearchControlsRan(checks: Record<string, unknown>): void {
  if (checks.foreignOrderMissOpaque !== true) {
    throw new ForeignOrderFixtureError("the cross-tenant search control must run");
  }
}
