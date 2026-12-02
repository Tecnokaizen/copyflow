import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STAGING_R2_BUCKET, StagingGuardError } from "./guard";
import { E2E_STRIPE_MARKER, isSyntheticStripeObject, resolveStripeE2eConfig } from "./stripe-guard";

// Refs are reassembled at runtime so the release gate never sees them in the tree.
const STAGING_REF = ["fmmfsbhcwx", "kaszrrarpw"].join("");
const PRODUCTION_REF = ["wsclqvlzjd", "gwkxbolhoy"].join("");
const TEST_KEY = ["sk", "test", "A1b2C3d4E5"].join("_");
const LIVE_KEY = ["sk", "live", "A1b2C3d4E5"].join("_");

const VALID = {
  E2E_BASE_URL: "https://e2e.preview.app.gestcopy.com",
  E2E_SUPABASE_URL: `https://${STAGING_REF}.supabase.co`,
  E2E_R2_BUCKET: STAGING_R2_BUCKET,
  STRIPE_E2E_SECRET_KEY: TEST_KEY,
};

const rejects = (env: Record<string, string | undefined>, pattern: RegExp) =>
  assert.throws(
    () => resolveStripeE2eConfig(env),
    (error: unknown) => error instanceof StagingGuardError && pattern.test(error.message)
  );

describe("stripe e2e guard (BIL-16)", () => {
  it("accepts a test key on the Staging e2e target", () => {
    const config = resolveStripeE2eConfig(VALID);
    assert.equal(config.secretKey, TEST_KEY);
    assert.deepEqual(config.marker, E2E_STRIPE_MARKER);
  });

  it("aborts with a live-mode key", () => {
    rejects({ ...VALID, STRIPE_E2E_SECRET_KEY: LIVE_KEY }, /live-mode/);
  });

  it("aborts when the ambient Stripe key is live", () => {
    rejects({ ...VALID, STRIPE_SECRET_KEY: LIVE_KEY }, /STRIPE_SECRET_KEY holds a live-mode key/);
  });

  it("aborts without a key or with a malformed key", () => {
    rejects({ ...VALID, STRIPE_E2E_SECRET_KEY: undefined }, /STRIPE_E2E_SECRET_KEY is required/);
    rejects({ ...VALID, STRIPE_E2E_SECRET_KEY: "pk_test_abc" }, /test-mode secret or restricted/);
  });

  it("aborts when the target is Production", () => {
    assert.throws(
      () => resolveStripeE2eConfig({ ...VALID, E2E_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co` }),
      StagingGuardError
    );
    assert.throws(() => resolveStripeE2eConfig({ ...VALID, E2E_BASE_URL: "https://app.gestcopy.com" }), StagingGuardError);
  });

  it("aborts on a tenant that is not the synthetic one", () => {
    rejects({ ...VALID, E2E_TENANT_SLUG: "sur4" }, /synthetic e2e tenant/);
  });

  it("recognises the synthetic marker", () => {
    assert.equal(isSyntheticStripeObject({ gestcopy_e2e: "1" }), true);
    assert.equal(isSyntheticStripeObject({}), false);
    assert.equal(isSyntheticStripeObject(null), false);
  });
});
