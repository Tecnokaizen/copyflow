import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

/**
 * SEC-3: every database suite in supabase/tests runs in some workflow or is
 * listed, with a reason, in supabase/tests/MANUAL_SUITES.md. Prevents suites
 * from silently falling out of CI.
 */
const root = path.resolve(__dirname, "../..");
const testsDir = path.join(root, "supabase/tests");
const workflowsDir = path.join(root, ".github/workflows");

const suites = readdirSync(testsDir)
  .filter((file) => /\.(sql|sh)$/.test(file))
  .map((file) => file.replace(/\.(sql|sh)$/, ""))
  .sort();

const workflows = readdirSync(workflowsDir)
  .filter((file) => /\.ya?ml$/.test(file))
  .map((file) => readFileSync(path.join(workflowsDir, file), "utf8"))
  .join("\n");

const manifest = readFileSync(path.join(testsDir, "MANUAL_SUITES.md"), "utf8");
const manualEntries = [...manifest.matchAll(/^- `([a-z0-9_]+)` — (.+)$/gm)].map((m) => ({
  name: m[1],
  reason: m[2].trim(),
}));
const manual = new Set(manualEntries.map((entry) => entry.name));

function referencedInWorkflows(name: string) {
  return new RegExp(`(^|[^a-z0-9_])${name}([^a-z0-9_]|$)`, "m").test(workflows);
}

describe("database suite coverage", () => {
  it("finds the database suites", () => {
    assert.ok(suites.length > 50, `found ${suites.length}`);
  });

  it("every suite runs in CI or is listed in MANUAL_SUITES.md", () => {
    const orphans = suites.filter((name) => !referencedInWorkflows(name) && !manual.has(name));
    assert.deepEqual(orphans, [], "add them to a workflow or justify them in supabase/tests/MANUAL_SUITES.md");
  });

  it("a suite is never both in CI and in the manual list", () => {
    const both = [...manual].filter((name) => referencedInWorkflows(name));
    assert.deepEqual(both, [], "remove CI suites from MANUAL_SUITES.md");
  });

  it("manual entries point to existing suites and carry a reason", () => {
    for (const entry of manualEntries) {
      assert.ok(suites.includes(entry.name), `stale manual entry ${entry.name}`);
      assert.ok(entry.reason.length >= 20, `reason too short for ${entry.name}`);
    }
  });
});
