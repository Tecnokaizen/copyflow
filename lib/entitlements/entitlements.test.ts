import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  checkTenantFeature,
  featureGateStatus,
  getTenantEntitlements,
  parseTenantEntitlements,
} from "./index";

const TENANT = "11111111-1111-4111-8111-111111111111";

const READ = {
  tenant_id: TENANT,
  access: "normal",
  plan: { code: "pro", subscription_id: "s-1", status: "active" },
  features: {
    quotes: { enabled: true, source: "override" },
    clients_import: { enabled: false, source: "held" },
    order_sticky_notes: { enabled: true, source: "override" },
    ai_voice_orders: { enabled: false, source: "none" },
  },
  storage: { limit_bytes: 53687091200, source: "current_plan", subscription_id: "s-1" },
  structural: ["core_clients", "core_orders", "core_team"],
};

type Rpc = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;

function client(rpc: Rpc) {
  const calls: string[] = [];
  const supabase = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push(name);
      return rpc(name, args);
    },
  } as unknown as SupabaseClient;
  return { supabase, calls };
}

describe("entitlements module (BIL-13, BIL-15)", () => {
  it("parses the single read", () => {
    const parsed = parseTenantEntitlements(READ);
    assert.equal(parsed?.plan?.code, "pro");
    assert.deepEqual(parsed?.features.quotes, { enabled: true, source: "override" });
    assert.equal(parsed?.storage?.limitBytes, 53687091200);
    assert.equal(parseTenantEntitlements({ ...READ, features: { x: { enabled: "yes", source: "plan" } } }), null);
    assert.equal(parseTenantEntitlements({ ...READ, access: "grace" }), null);
  });

  it("reads once per client and tenant", async () => {
    const { supabase, calls } = client(async () => ({ data: READ, error: null }));
    await Promise.all([
      checkTenantFeature(supabase, TENANT, "quotes"),
      checkTenantFeature(supabase, TENANT, "order_sticky_notes"),
      getTenantEntitlements(supabase, TENANT),
    ]);
    assert.deepEqual(calls, ["resolve_tenant_entitlements_v1"]);
  });

  it("reports the source and treats unknown codes as not included", async () => {
    const { supabase } = client(async () => ({ data: READ, error: null }));
    assert.deepEqual(await checkTenantFeature(supabase, TENANT, "clients_import"), {
      status: "ok",
      enabled: false,
      source: "held",
    });
    assert.deepEqual(await checkTenantFeature(supabase, TENANT, "does_not_exist"), {
      status: "ok",
      enabled: false,
      source: "none",
    });
  });

  it("3.6 a failed read is unavailable (503), a missing feature is 403", async () => {
    const down = client(async () => ({ data: null, error: { code: "08006", message: "connection" } }));
    const unavailable = await checkTenantFeature(down.supabase, TENANT, "quotes");
    assert.deepEqual(unavailable, { status: "unavailable" });
    assert.equal(featureGateStatus(unavailable), 503);

    const up = client(async () => ({ data: READ, error: null }));
    assert.equal(featureGateStatus(await checkTenantFeature(up.supabase, TENANT, "ai_voice_orders")), 403);
    assert.equal(featureGateStatus(await checkTenantFeature(up.supabase, TENANT, "quotes")), 200);
  });

  it("no membership (NULL) enables nothing", async () => {
    const { supabase } = client(async () => ({ data: null, error: null }));
    const check = await checkTenantFeature(supabase, TENANT, "quotes");
    assert.deepEqual(check, { status: "ok", enabled: false, source: "none" });
  });

  it("before migration A1 it falls back to tenant_has_feature with today's answer", async () => {
    const { supabase, calls } = client(async (name, args) => {
      if (name === "resolve_tenant_entitlements_v1") {
        return { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
      }
      return { data: args.p_code === "quotes", error: null };
    });
    assert.equal((await checkTenantFeature(supabase, TENANT, "quotes")).status, "ok");
    assert.deepEqual(await checkTenantFeature(supabase, TENANT, "quotes"), { status: "ok", enabled: true, source: "plan" });
    assert.deepEqual(await checkTenantFeature(supabase, TENANT, "order_sticky_notes"), { status: "ok", enabled: false, source: "none" });
    assert.equal(calls.filter((c) => c === "resolve_tenant_entitlements_v1").length, 1);
  });
});
