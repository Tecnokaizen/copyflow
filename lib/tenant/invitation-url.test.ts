import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  assertInvitationOrigin,
  buildInvitationAcceptUrl,
  INVITATION_ORIGIN_ERROR,
  resolveInvitationOrigin,
} from "./invitation-url";

const preview = (host: string | undefined, extra: Record<string, string> = {}) => ({
  VERCEL: "1",
  VERCEL_ENV: "preview",
  VERCEL_BRANCH_URL: host,
  ...extra,
});
const throwsOrigin = (fn: () => unknown) => assert.throws(fn, new RegExp(`^Error: ${INVITATION_ORIGIN_ERROR}:`));

describe("invitation origin: Production", () => {
  it("is byte-identical to the previous format", () => {
    assert.equal(
      buildInvitationAcceptUrl("sur4", "a b/c", { VERCEL: "1", VERCEL_ENV: "production" }),
      "https://sur4.app.gestcopy.com/invitations/accept?token=a%20b%2Fc"
    );
  });
  it("ignores Preview variables", () => {
    const url = buildInvitationAcceptUrl("sur4", "t", {
      VERCEL_ENV: "production",
      VERCEL_BRANCH_URL: "evil.example.com",
      TENANT_PREVIEW_BASE_DOMAIN: "evil.example.com",
    });
    assert.equal(url, "https://sur4.app.gestcopy.com/invitations/accept?token=t");
  });
});

describe("invitation origin: Preview", () => {
  it("uses the branch host with ?tenant and never a Production host", () => {
    const url = buildInvitationAcceptUrl("e2e", "t0k", preview("copyflow-git-fix-x-tecnokaizen.vercel.app"));
    assert.equal(url, "https://copyflow-git-fix-x-tecnokaizen.vercel.app/invitations/accept?tenant=e2e&token=t0k");
  });
  it("rejects external, malformed and Production hosts", () => {
    for (const host of [
      undefined, "", "evil.example.com", "app.gestcopy.com", "e2e.app.gestcopy.com",
      "x.preview.app.gestcopy.com", "a b.vercel.app", "x.vercel.app:8443", "u:p@x.vercel.app",
      "x.vercel.app/path", "x.vercel.app.evil.com", "localhost", "-x.vercel.app", "X..vercel.app",
    ]) {
      throwsOrigin(() => resolveInvitationOrigin("e2e", preview(host)));
    }
  });
  it("accepts the Production-suffix base only when it is exactly preview.app.gestcopy.com and configured", () => {
    const ok = preview("preview.app.gestcopy.com", { TENANT_PREVIEW_BASE_DOMAIN: "preview.app.gestcopy.com" });
    assert.equal(resolveInvitationOrigin("e2e", ok).origin, "https://preview.app.gestcopy.com");
    throwsOrigin(() => resolveInvitationOrigin("e2e", preview("preview.app.gestcopy.com")));
    throwsOrigin(() => resolveInvitationOrigin("e2e", preview("e2e.preview.app.gestcopy.com", { TENANT_PREVIEW_BASE_DOMAIN: "e2e.preview.app.gestcopy.com" })));
  });
  it("is case-insensitive on the host and does not read request-controlled values", () => {
    assert.equal(
      resolveInvitationOrigin("e2e", preview("COPYFLOW-X.VERCEL.APP", { HTTP_HOST: "evil.example.com" })).origin,
      "https://copyflow-x.vercel.app"
    );
  });
});

describe("invitation origin: unknown environments fail closed", () => {
  it("never falls back to Production", () => {
    for (const env of [
      {}, { VERCEL_ENV: "" }, { VERCEL_ENV: "staging" }, { VERCEL_ENV: "Production" },
      { VERCEL_ENV: "development", VERCEL: "1" }, { NODE_ENV: "test" }, { NODE_ENV: "production" },
      { VERCEL: "1" }, { VERCEL: "1", NODE_ENV: "development" },
    ]) {
      throwsOrigin(() => resolveInvitationOrigin("sur4", env));
    }
  });
  it("local development uses the local tenant host", () => {
    assert.equal(resolveInvitationOrigin("sur4", { NODE_ENV: "development", PORT: "3000" }).origin, "http://sur4.localhost:3000");
  });
});

describe("invitation origin: tenant slug", () => {
  it("rejects invalid slugs in every environment", () => {
    for (const slug of ["", "A", "a b", "a/b", "a.b", "-a", "a-", "a--b", "x".repeat(64), "a@evil.com"]) {
      throwsOrigin(() => assertInvitationOrigin(slug, { VERCEL_ENV: "production" }));
      throwsOrigin(() => assertInvitationOrigin(slug, preview("x.vercel.app")));
    }
  });
});

describe("invitation routes wiring", () => {
  const root = path.join(import.meta.dirname, "../..");
  for (const file of ["app/api/team/invitations/route.ts", "app/api/team/invitations/[id]/resend/route.ts"]) {
    it(`${file} checks the origin before any token is created or rotated`, () => {
      const src = readFileSync(path.join(root, file), "utf8");
      const preflight = src.indexOf("assertInvitationOrigin(context.tenant.slug)");
      const rpc = src.search(/supabase\.rpc\("(create|resend)_tenant_invitation"/);
      assert.ok(preflight > 0 && rpc > preflight);
    });
  }
});

import { invitationEntryUrl } from "./invitation-url";

describe("post-acceptance entry URL", () => {
  it("Production: tenant origin unchanged", () => {
    assert.equal(invitationEntryUrl("sur4", { VERCEL: "1", VERCEL_ENV: "production" }), "https://sur4.app.gestcopy.com");
  });
  it("Preview: branch host + ?tenant, never a Production host", () => {
    assert.equal(
      invitationEntryUrl("e2e", { VERCEL: "1", VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "copyflow-git-x-tecnokaizen.vercel.app" }),
      "https://copyflow-git-x-tecnokaizen.vercel.app/?tenant=e2e"
    );
  });
  it("unknown environments and bad hosts fail closed", () => {
    for (const env of [{}, { VERCEL_ENV: "staging" }, { VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "e2e.app.gestcopy.com" }]) {
      assert.throws(() => invitationEntryUrl("e2e", env), new RegExp(INVITATION_ORIGIN_ERROR));
    }
  });
  it("accept and signup routes use the environment-aware resolver, not tenantOrigin", () => {
    const root = path.join(import.meta.dirname, "../..");
    const accept = readFileSync(path.join(root, "app/api/invitations/accept/route.ts"), "utf8");
    const signup = readFileSync(path.join(root, "app/api/invitations/signup/route.ts"), "utf8");
    assert.match(accept, /invitationEntryUrl\(mapped\.tenant\.slug\)/);
    assert.doesNotMatch(accept, /tenantOrigin/);
    assert.match(signup, /entryUrl: \(slug\) => invitationEntryUrl\(slug\)/);
  });
});
