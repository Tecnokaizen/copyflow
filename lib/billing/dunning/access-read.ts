import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { parseBillingAccess, type BillingAccessRead } from "./access-state";

/**
 * Billing access state of a tenant (BIL-17). `unavailable` on any error: the
 * callers never block on an unreadable state (same tolerance as the inactive
 * tenant gate, OQ-10).
 */
export async function resolveTenantBillingAccess(
  supabase: SupabaseClient,
  tenantId: string
): Promise<BillingAccessRead> {
  const { data, error } = await supabase.rpc("resolve_tenant_billing_access_v1", {
    p_tenant_id: tenantId,
  });
  if (error) {
    return { status: "unavailable" };
  }
  const access = parseBillingAccess(data);
  return access ? { status: "ok", access } : { status: "unavailable" };
}

/** Billing access state for the tenant behind a host slug. */
export async function resolveBillingAccessForSlug(
  supabase: SupabaseClient,
  slug: string
): Promise<BillingAccessRead> {
  const { data, error } = await supabase
    .from("tenants")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (error || !data || typeof data.id !== "string") {
    return { status: "unavailable" };
  }
  return resolveTenantBillingAccess(supabase, data.id);
}
