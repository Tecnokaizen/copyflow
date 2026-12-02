import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assertSearchControlsRan,
  isOpaqueSearchMiss,
  referenceNumber,
  resolveForeignOrderFixture,
  STAGING_FOREIGN_ORDER,
  syntheticPhone,
} from "./orders-search";

describe("E2E search helpers (ORD-11, ORD-13)", () => {
  it("the pinned foreign order belongs to another tenant than e2e", () => {
    assert.equal(resolveForeignOrderFixture().tenantSlug, "demo");
    assert.throws(() => resolveForeignOrderFixture({ ...STAGING_FOREIGN_ORDER, tenantSlug: "e2e" }), /other than e2e/);
    assert.throws(() => resolveForeignOrderFixture({ ...STAGING_FOREIGN_ORDER, orderId: "nope" }), /UUID/);
  });

  it("a miss is only opaque when empty and without the foreign order", () => {
    assert.equal(isOpaqueSearchMiss({ results: [], has_more: false }, STAGING_FOREIGN_ORDER), true);
    assert.equal(isOpaqueSearchMiss({ results: [{ id: STAGING_FOREIGN_ORDER.orderId }] }, STAGING_FOREIGN_ORDER), false);
    assert.equal(isOpaqueSearchMiss({ results: [], echo: STAGING_FOREIGN_ORDER.reference }, STAGING_FOREIGN_ORDER), false);
    assert.equal(isOpaqueSearchMiss(null, STAGING_FOREIGN_ORDER), false);
  });

  it("the phone is the same number stored with spaces and typed with +34", () => {
    const phone = syntheticPhone(1_764_000_123_456);
    assert.match(phone.stored, /^9\d{2} \d{2} \d{2} \d{2}$/);
    assert.equal(phone.international.replace(/\D/g, ""), `34${phone.stored.replace(/\D/g, "")}`);
  });

  it("extracts the number of a reference", () => {
    assert.equal(referenceNumber("E2E-0123"), "0123");
    assert.throws(() => referenceNumber("SIN-NUMERO"));
  });

  it("a run without the negative control cannot pass", () => {
    assert.throws(() => assertSearchControlsRan({}), /must run/);
    assert.doesNotThrow(() => assertSearchControlsRan({ foreignOrderMissOpaque: true }));
  });
});
