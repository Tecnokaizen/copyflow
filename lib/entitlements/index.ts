/**
 * Shared entitlements module (BIL-13, BIL-14, BIL-15). The only place in
 * application code that reads tenant entitlements from the database.
 *
 * One read (`resolve_tenant_entitlements_v1`) per tenant and client, cached
 * for the life of the client (one per request). An error is reported as
 * `unavailable`, never as «not included», so routes can answer 503 instead of
 * 403. Until migration A1 is applied, a missing function falls back to the
 * per-feature resolver (`tenant_has_feature`), which returns exactly what it
 * returns today.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type EntitlementSource = "override" | "plan" | "held" | "none";

export type FeatureEntitlement = { enabled: boolean; source: EntitlementSource };

export type TenantEntitlements = {
  tenantId: string;
  access: "normal" | "inactive";
  plan: { code: string; subscriptionId: string; status: string } | null;
  features: Record<string, FeatureEntitlement>;
  storage: { limitBytes: number; source: string; subscriptionId: string | null } | null;
  structural: string[];
};

export type EntitlementsRead =
  | { status: "ok"; entitlements: TenantEntitlements }
  | { status: "unavailable" }
  | { status: "legacy" };

export type FeatureCheck =
  | { status: "ok"; enabled: boolean; source: EntitlementSource }
  | { status: "unavailable" };

export const ENTITLEMENTS_RPC = "resolve_tenant_entitlements_v1";
/** Per-feature resolver kept as fallback until A1 is in every environment. */
export const LEGACY_FEATURE_RPC = "tenant_has_feature";

const SOURCES = new Set<EntitlementSource>(["override", "plan", "held", "none"]);

const cache = new WeakMap<object, Map<string, Promise<EntitlementsRead>>>();

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function parseTenantEntitlements(raw: unknown): TenantEntitlements | null {
  const r = record(raw);
  if (!r || typeof r.tenant_id !== "string") return null;
  if (r.access !== "normal" && r.access !== "inactive") return null;
  const featuresRaw = record(r.features);
  if (!featuresRaw) return null;

  const features: Record<string, FeatureEntitlement> = {};
  for (const [code, value] of Object.entries(featuresRaw)) {
    const f = record(value);
    if (!f || typeof f.enabled !== "boolean" || !SOURCES.has(f.source as EntitlementSource)) {
      return null;
    }
    features[code] = { enabled: f.enabled, source: f.source as EntitlementSource };
  }

  const planRaw = record(r.plan);
  const plan =
    planRaw &&
    typeof planRaw.code === "string" &&
    typeof planRaw.subscription_id === "string" &&
    typeof planRaw.status === "string"
      ? { code: planRaw.code, subscriptionId: planRaw.subscription_id, status: planRaw.status }
      : null;

  const storageRaw = record(r.storage);
  const limit = storageRaw ? Number(storageRaw.limit_bytes) : Number.NaN;
  const storage =
    storageRaw && Number.isFinite(limit) && typeof storageRaw.source === "string"
      ? {
          limitBytes: limit,
          source: storageRaw.source,
          subscriptionId:
            typeof storageRaw.subscription_id === "string" ? storageRaw.subscription_id : null,
        }
      : null;

  const structural = Array.isArray(r.structural)
    ? r.structural.filter((v): v is string => typeof v === "string")
    : [];

  return { tenantId: r.tenant_id, access: r.access, plan, features, storage, structural };
}

/** PostgREST / Postgres «function does not exist». */
function isMissingFunction(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    /could not find the function/i.test(error.message ?? "")
  );
}

async function readEntitlements(
  supabase: SupabaseClient,
  tenantId: string
): Promise<EntitlementsRead> {
  try {
    const { data, error } = await supabase.rpc(ENTITLEMENTS_RPC, { p_tenant_id: tenantId });
    if (isMissingFunction(error)) {
      return { status: "legacy" };
    }
    if (error) {
      return { status: "unavailable" };
    }
    const parsed = parseTenantEntitlements(data);
    // NULL = no active membership: nothing is entitled, but the read worked.
    if (data === null) {
      return {
        status: "ok",
        entitlements: {
          tenantId,
          access: "inactive",
          plan: null,
          features: {},
          storage: null,
          structural: [],
        },
      };
    }
    return parsed ? { status: "ok", entitlements: parsed } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

/** Entitlements of a tenant, read once per client (request). */
export function getTenantEntitlements(
  supabase: SupabaseClient,
  tenantId: string
): Promise<EntitlementsRead> {
  let perClient = cache.get(supabase);
  if (!perClient) {
    perClient = new Map();
    cache.set(supabase, perClient);
  }
  let pending = perClient.get(tenantId);
  if (!pending) {
    pending = readEntitlements(supabase, tenantId);
    perClient.set(tenantId, pending);
  }
  return pending;
}

async function legacyFeature(
  supabase: SupabaseClient,
  tenantId: string,
  code: string
): Promise<FeatureCheck> {
  try {
    const { data, error } = await supabase.rpc(LEGACY_FEATURE_RPC, {
      p_tenant_id: tenantId,
      p_code: code,
    });
    if (error) return { status: "unavailable" };
    return { status: "ok", enabled: data === true, source: data === true ? "plan" : "none" };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * One feature with its source. A code unknown to the catalog is not enabled
 * (`none`), as `tenant_has_feature` answers today.
 */
export async function checkTenantFeature(
  supabase: SupabaseClient,
  tenantId: string,
  code: string
): Promise<FeatureCheck> {
  const read = await getTenantEntitlements(supabase, tenantId);
  if (read.status === "legacy") {
    return legacyFeature(supabase, tenantId, code);
  }
  if (read.status === "unavailable") {
    return { status: "unavailable" };
  }
  const feature = read.entitlements.features[code];
  return feature
    ? { status: "ok", enabled: feature.enabled, source: feature.source }
    : { status: "ok", enabled: false, source: "none" };
}

/** HTTP status for a feature gate (BIL-15, AUTH-01): 503 unavailable, 403 missing. */
export function featureGateStatus(check: FeatureCheck): 200 | 403 | 503 {
  if (check.status === "unavailable") return 503;
  return check.enabled ? 200 : 403;
}
