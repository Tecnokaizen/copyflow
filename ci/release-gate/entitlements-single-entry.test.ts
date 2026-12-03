/**
 * BIL-14 (consolidate-tenant-entitlements): application code reads tenant
 * entitlements only through the shared module. A direct RPC call to an
 * entitlements resolver anywhere else fails CI and names the file.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const root = path.join(import.meta.dirname, "../..");
const SCANNED = ["app", "lib", "components", "scripts"];

/** The shared module, and the legacy wrapper until consumers move to it. */
const ALLOWED = new Set([
  "lib/entitlements/index.ts",
  "lib/features/tenant-has-feature.ts",
]);

const DIRECT_CALL =
  /\.rpc\(\s*["'`](tenant_has_feature|resolve_tenant_storage_capacity_v1|resolve_tenant_entitlements_v1)["'`]/;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (/\.(ts|tsx|mts)$/.test(entry) && !/\.test\.(ts|tsx|mts)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

export function findDirectEntitlementCalls(files: Array<{ file: string; source: string }>) {
  return files
    .filter(({ file }) => !ALLOWED.has(file))
    .filter(({ source }) => DIRECT_CALL.test(source))
    .map(({ file }) => file);
}

describe("entitlements single entry (BIL-14)", () => {
  it("no direct entitlement RPC outside the shared module", () => {
    const files = SCANNED.flatMap((dir) => {
      const full = path.join(root, dir);
      try {
        return sourceFiles(full);
      } catch {
        return [];
      }
    }).map((full) => ({
      file: path.relative(root, full).split(path.sep).join("/"),
      source: readFileSync(full, "utf8"),
    }));
    assert.ok(files.length > 100, `scanned ${files.length} files`);
    assert.deepEqual(findDirectEntitlementCalls(files), []);
  });

  it("names the offending file", () => {
    const offenders = findDirectEntitlementCalls([
      { file: "app/api/orders/route.ts", source: 'await supabase.rpc("tenant_has_feature", {})' },
      { file: "lib/entitlements/index.ts", source: 'supabase.rpc("resolve_tenant_entitlements_v1")' },
      { file: "lib/x.ts", source: "// tenant_has_feature is mentioned in a comment" },
    ]);
    assert.deepEqual(offenders, ["app/api/orders/route.ts"]);
  });
});
