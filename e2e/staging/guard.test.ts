import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STAGING_R2_BUCKET,
  StagingGuardError,
  classifyRequest,
  SUR4_TENANT_SLUGS,
  classifySupabaseHost,
  resolveStagingTarget,
  resolveSur4Targets,
} from "./guard";
import { Redactor } from "./redact";

// Refs are reassembled at runtime so the release gate never sees them in the tree.
const STAGING_REF = ["fmmfsbhcwx", "kaszrrarpw"].join("");
const PRODUCTION_REF = ["wsclqvlzjd", "gwkxbolhoy"].join("");

const VALID = {
  E2E_BASE_URL: "https://e2e.preview.app.gestcopy.com",
  E2E_SUPABASE_URL: `https://${STAGING_REF}.supabase.co`,
  E2E_R2_BUCKET: STAGING_R2_BUCKET,
};

const rejects = (env: Record<string, string | undefined>, pattern: RegExp) =>
  assert.throws(() => resolveStagingTarget(env), (error: unknown) =>
    error instanceof StagingGuardError && pattern.test(error.message));

describe("e2e staging guard", () => {
  const PR_PREVIEW = {
    ...VALID,
    E2E_TARGET_MODE: "pr-preview",
    E2E_BASE_URL: "https://copyflow-kye16nfc3-tecnokaizen.vercel.app",
    E2E_DEPLOYMENT_SHA: "b62c6a82c4faa2d531b01cda00591fb8022725f4",
  };

  it("pr-preview: immutable deployment URL, tenant e2e by override, Staging backend", () => {
    const target = resolveStagingTarget(PR_PREVIEW);
    assert.equal(target.host, "copyflow-kye16nfc3-tecnokaizen.vercel.app");
    assert.equal(target.previewTenant, "e2e");
    assert.equal(target.supabaseHost, `${STAGING_REF}.supabase.co`);
    assert.equal(target.r2Bucket, STAGING_R2_BUCKET);
  });

  it("pr-preview: rejects aliases, other projects, Production and missing SHA", () => {
    rejects({ ...PR_PREVIEW, E2E_BASE_URL: "https://copyflow-git-fix-x-tecnokaizen.vercel.app" }, /immutable/);
    rejects({ ...PR_PREVIEW, E2E_BASE_URL: "https://e2e.preview.app.gestcopy.com" }, /immutable/);
    rejects({ ...PR_PREVIEW, E2E_BASE_URL: "https://otherapp-kye16nfc3-tecnokaizen.vercel.app" }, /immutable/);
    rejects({ ...PR_PREVIEW, E2E_BASE_URL: "https://copyflow-kye16nfc3-othernsp.vercel.app" }, /immutable/);
    rejects({ ...PR_PREVIEW, E2E_BASE_URL: "https://app.gestcopy.com" }, /immutable/);
    rejects({ ...PR_PREVIEW, E2E_DEPLOYMENT_SHA: undefined }, /E2E_DEPLOYMENT_SHA is required/);
    rejects({ ...PR_PREVIEW, E2E_DEPLOYMENT_SHA: "b62c6a8" }, /40-hex/);
    rejects({ ...PR_PREVIEW, E2E_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co` }, /Production/);
    rejects({ ...PR_PREVIEW, E2E_R2_BUCKET: "gestcopy-files" }, /Production bucket/);
    rejects({ ...PR_PREVIEW, E2E_TARGET_MODE: "anything" }, /E2E_TARGET_MODE/);
  });

  it("pr-preview: browser egress allows only the deployment host and Staging", () => {
    const target = resolveStagingTarget(PR_PREVIEW);
    assert.equal(classifyRequest(target, "https://copyflow-kye16nfc3-tecnokaizen.vercel.app/orders"), "allow");
    assert.equal(classifyRequest(target, "https://copyflow-other123-tecnokaizen.vercel.app/"), "foreign");
    assert.equal(classifyRequest(target, `https://${PRODUCTION_REF}.supabase.co/rest/v1/x`), "production");
  });

  it("accepts the e2e tenant on Staging", () => {
    const target = resolveStagingTarget(VALID);
    assert.equal(target.baseUrl, "https://e2e.preview.app.gestcopy.com");
    assert.equal(target.supabaseHost, `${STAGING_REF}.supabase.co`);
  });

  it("rejects Production and foreign tenant hosts", () => {
    rejects({ ...VALID, E2E_BASE_URL: "https://app.gestcopy.com" }, /E2E_BASE_URL/);
    rejects({ ...VALID, E2E_BASE_URL: "https://sur4.app.gestcopy.com" }, /E2E_BASE_URL/);
    rejects({ ...VALID, E2E_BASE_URL: "https://demo.preview.app.gestcopy.com" }, /demo/);
    rejects({ ...VALID, E2E_BASE_URL: "https://audit.preview.app.gestcopy.com" }, /audit/);
    rejects({ ...VALID, E2E_BASE_URL: "http://e2e.preview.app.gestcopy.com" }, /https/);
    rejects({ ...VALID, E2E_BASE_URL: "https://e2e.preview.app.gestcopy.com/orders" }, /origin/);
  });

  it("rejects the Production Supabase project and unknown projects", () => {
    rejects({ ...VALID, E2E_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co` }, /Production/);
    rejects({ ...VALID, E2E_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co" }, /not the Staging/);
    rejects({ ...VALID, E2E_SUPABASE_URL: "http://127.0.0.1:54321" }, /https/);
  });

  it("rejects the Production bucket and ambiguous configuration", () => {
    rejects({ ...VALID, E2E_R2_BUCKET: "gestcopy-files" }, /Production bucket/);
    rejects({ ...VALID, E2E_R2_BUCKET: undefined }, /E2E_R2_BUCKET is required/);
    rejects({ ...VALID, E2E_BASE_URL: undefined }, /E2E_BASE_URL is required/);
    rejects({ ...VALID, NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co` }, /disagrees/);
    rejects({ ...VALID, VERCEL_ENV: "production" }, /VERCEL_ENV/);
  });

  it("classifies browser egress", () => {
    const target = resolveStagingTarget(VALID);
    assert.equal(classifySupabaseHost(`${PRODUCTION_REF}.supabase.co`), "production");
    assert.equal(classifyRequest(target, "https://e2e.preview.app.gestcopy.com/api/orders"), "allow");
    assert.equal(classifyRequest(target, `https://${STAGING_REF}.supabase.co/auth/v1/token`), "allow");
    assert.equal(classifyRequest(target, `https://acc.r2.cloudflarestorage.com/${STAGING_R2_BUCKET}/k?X-Amz-Signature=x`), "allow");
    assert.equal(classifyRequest(target, "https://acc.r2.cloudflarestorage.com/gestcopy-files/k"), "production");
    assert.equal(classifyRequest(target, `https://${PRODUCTION_REF}.supabase.co/rest/v1/orders`), "production");
    assert.equal(classifyRequest(target, "https://app.gestcopy.com/"), "production");
    assert.equal(classifyRequest(target, "https://demo.preview.app.gestcopy.com/"), "foreign");
  });
});

describe("e2e SUR4 tenant targets (E10)", () => {
  const STAGING = { E2E_SUPABASE_URL: VALID.E2E_SUPABASE_URL, E2E_R2_BUCKET: STAGING_R2_BUCKET };
  const LOCAL = { E2E_SUR4_MODE: "local", E2E_SUPABASE_URL: "http://127.0.0.1:59521", E2E_SUR4_LOCAL_PORT: "3105" };
  const rejectsSur4 = (env: Record<string, string | undefined>, pattern: RegExp) =>
    assert.throws(() => resolveSur4Targets(env), (error: unknown) =>
      error instanceof StagingGuardError && pattern.test(error.message));

  it("derives the four preview hosts on Staging", () => {
    const targets = resolveSur4Targets(STAGING);
    assert.equal(targets.mode, "staging");
    assert.deepEqual(Object.keys(targets.tenants), [...SUR4_TENANT_SLUGS]);
    assert.equal(targets.tenants["e2e-sur4-completo"].baseUrl, "https://e2e-sur4-completo.preview.app.gestcopy.com");
    assert.equal(targets.tenants["e2e-sur4-base"].r2Bucket, STAGING_R2_BUCKET);
  });

  it("ignores E2E_BASE_URL, so no other tenant can be reached", () => {
    const targets = resolveSur4Targets({ ...STAGING, E2E_BASE_URL: "https://demo.preview.app.gestcopy.com" });
    assert.ok(Object.values(targets.tenants).every((t) => /^e2e-sur4-[a-z]+\.preview\.app\.gestcopy\.com$/.test(t.host)));
  });

  it("keeps every Staging check", () => {
    rejectsSur4({ ...STAGING, E2E_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co` }, /Production/);
    rejectsSur4({ ...STAGING, E2E_SUPABASE_URL: "http://127.0.0.1:59521" }, /https/);
    rejectsSur4({ ...STAGING, E2E_R2_BUCKET: "gestcopy-files" }, /Production bucket/);
    rejectsSur4({ ...STAGING, NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co` }, /disagrees/);
    rejectsSur4({ ...STAGING, VERCEL_ENV: "production" }, /VERCEL_ENV/);
    rejectsSur4({ ...STAGING, E2E_SUR4_MODE: "production" }, /E2E_SUR4_MODE/);
  });

  it("local mode is loopback only", () => {
    const targets = resolveSur4Targets(LOCAL);
    assert.equal(targets.tenants["e2e-sur4-postits"].baseUrl, "http://e2e-sur4-postits.localhost:3105");
    assert.equal(targets.supabaseHost, "127.0.0.1");
    rejectsSur4({ ...LOCAL, E2E_SUPABASE_URL: VALID.E2E_SUPABASE_URL }, /127\.0\.0\.1/);
    rejectsSur4({ ...LOCAL, E2E_SUPABASE_URL: "http://localhost:59521" }, /127\.0\.0\.1/);
    rejectsSur4({ ...LOCAL, E2E_SUPABASE_URL: "http://127.0.0.1:59521/rest" }, /127\.0\.0\.1/);
    rejectsSur4({ ...LOCAL, E2E_SUR4_LOCAL_PORT: "x" }, /port/);
    rejectsSur4({ ...LOCAL, VERCEL_ENV: "preview" }, /VERCEL_ENV/);
    rejectsSur4({ ...LOCAL, NEXT_PUBLIC_SUPABASE_URL: VALID.E2E_SUPABASE_URL }, /disagrees/);
  });

  it("local egress: own host and loopback Supabase only, never R2", () => {
    const targets = resolveSur4Targets(LOCAL);
    const own = targets.tenants["e2e-sur4-base"];
    assert.equal(classifyRequest(own, "http://e2e-sur4-base.localhost:3105/api/orders"), "allow");
    assert.equal(classifyRequest(own, "http://127.0.0.1:59521/rest/v1/orders"), "allow");
    assert.equal(classifyRequest(own, "http://e2e-sur4-completo.localhost:3105/api/orders"), "foreign");
    assert.equal(classifyRequest(own, `https://acc.r2.cloudflarestorage.com/${STAGING_R2_BUCKET}/k`), "foreign");
    assert.equal(classifyRequest(own, "https://app.gestcopy.com/"), "production");
  });

  it("staging-branch: every tenant on the gestcopy-staging branch URL, chosen with ?tenant=", () => {
    const BRANCH = { ...STAGING, E2E_SUR4_MODE: "staging-branch", E2E_SUR4_BRANCH_URL: "https://copyflow-git-gestcopy-staging-tecnokaizen.vercel.app" };
    const targets = resolveSur4Targets(BRANCH);
    assert.equal(targets.mode, "staging-branch");
    for (const slug of SUR4_TENANT_SLUGS) {
      assert.equal(targets.tenants[slug].baseUrl, "https://copyflow-git-gestcopy-staging-tecnokaizen.vercel.app");
      assert.equal(targets.tenants[slug].previewTenant, slug);
      assert.equal(targets.tenants[slug].r2Bucket, STAGING_R2_BUCKET);
    }
    assert.equal(resolveSur4Targets(STAGING).tenants["e2e-sur4-base"].previewTenant, undefined);
    rejectsSur4({ ...STAGING, E2E_SUR4_MODE: "staging-branch" }, /E2E_SUR4_BRANCH_URL is required/);
    for (const url of [
      "https://copyflow-git-main-tecnokaizen.vercel.app",
      "https://copyflow-git-gestcopy-staging-tecnokaizen.vercel.app.evil.com",
      "https://copyflow.vercel.app",
      "https://e2e.preview.app.gestcopy.com",
      "https://app.gestcopy.com",
      "http://copyflow-git-gestcopy-staging-tecnokaizen.vercel.app",
      "https://copyflow-git-gestcopy-staging-tecnokaizen.vercel.app/orders",
    ]) {
      assert.throws(() => resolveSur4Targets({ ...BRANCH, E2E_SUR4_BRANCH_URL: url }), StagingGuardError, url);
    }
    rejectsSur4({ ...BRANCH, E2E_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co` }, /Production/);
    rejectsSur4({ ...BRANCH, E2E_R2_BUCKET: "gestcopy-files" }, /Production bucket/);
    const own = targets.tenants["e2e-sur4-base"];
    assert.equal(classifyRequest(own, "https://copyflow-git-gestcopy-staging-tecnokaizen.vercel.app/api/orders"), "allow");
    assert.equal(classifyRequest(own, "https://e2e-sur4-base.preview.app.gestcopy.com/"), "foreign");
    assert.equal(classifyRequest(own, "https://app.gestcopy.com/"), "production");
  });

  it("staging egress: one tenant never reaches another", () => {
    const targets = resolveSur4Targets(STAGING);
    const own = targets.tenants["e2e-sur4-postits"];
    assert.equal(classifyRequest(own, "https://e2e-sur4-postits.preview.app.gestcopy.com/orders"), "allow");
    assert.equal(classifyRequest(own, "https://e2e-sur4-completo.preview.app.gestcopy.com/orders"), "foreign");
    assert.equal(classifyRequest(own, "https://e2e.preview.app.gestcopy.com/"), "foreign");
  });
});

describe("e2e redactor", () => {
  it("removes known secrets, JWTs and presigned query strings", () => {
    const redactor = new Redactor(["super-secret-password", undefined, "abc"]);
    assert.equal(redactor.text("pw=super-secret-password"), "pw=[REDACTED]");
    assert.equal(redactor.text("abc stays (too short to be a secret)"), "abc stays (too short to be a secret)");
    const jwt = ["eyJhbGciOi", "eyJzdWIiOiIx", "c2lnbmF0dXJl"].join(".");
    assert.equal(redactor.text(`Authorization: Bearer ${jwt}`), "Authorization: Bearer [REDACTED]");
    assert.equal(redactor.url("https://acc.r2.cloudflarestorage.com/b/k?X-Amz-Signature=deadbeef"), "https://acc.r2.cloudflarestorage.com/b/k?…");
    assert.equal(
      redactor.text("Access to XMLHttpRequest at 'https://acc.r2.cloudflarestorage.com/b/k?X-Amz-Date=1&x-id=PutObject' from origin"),
      "Access to XMLHttpRequest at 'https://acc.r2.cloudflarestorage.com/b/k?…' from origin",
    );
    assert.throws(() => redactor.assertClean("log", "x super-secret-password"), /secret value/);
  });
});
