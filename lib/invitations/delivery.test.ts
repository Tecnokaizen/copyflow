import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { issueInvitationDelivery, mapInvitationRecord, type IssueRpc } from "./delivery";
import { toPublicCreatedInvitation } from "@/lib/access/types";

const TENANT = "11111111-1111-4111-8111-111111111111";
const ACTOR = "22222222-2222-4222-8222-222222222222";
const INVITATION = "33333333-3333-4333-8333-333333333333";
const ISSUED = "a".repeat(64);
const LEGACY = "b".repeat(64);

const rpcRow = (extra: Record<string, unknown> = {}) => ({
  invitation_id: INVITATION,
  tenant_id: TENANT,
  tenant_name: "Copistería",
  tenant_slug: "copisteria",
  email: "persona@example.test",
  role: "staff",
  name: null,
  add_to_personal: false,
  expires_at: "2026-12-06T00:00:00Z",
  send_attempts: 1,
  ...extra,
});

function issueReturning(result: { data: unknown; error: { code?: string; message?: string } | null }) {
  const calls: Array<Parameters<IssueRpc>[1]> = [];
  const issue: IssueRpc = async (_fn, args) => {
    calls.push(args);
    return result;
  };
  return { issue, calls };
}

describe("SEC-2 invitation delivery", () => {
  it("uses the token issued by the service_role RPC and binds invitation, tenant and actor", async () => {
    const { issue, calls } = issueReturning({ data: rpcRow({ token: ISSUED }), error: null });
    const result = await issueInvitationDelivery({ rpcData: rpcRow(), tenantId: TENANT, actorUserId: ACTOR, issue });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.source, "issued");
    assert.equal(result.invitation.token, ISSUED);
    assert.deepEqual(calls, [{ p_invitation_id: INVITATION, p_tenant_id: TENANT, p_actor_user_id: ACTOR }]);
  });

  it("ignores a legacy token in the create/resend payload when issue succeeds", async () => {
    const { issue } = issueReturning({ data: rpcRow({ token: ISSUED }), error: null });
    const result = await issueInvitationDelivery({ rpcData: rpcRow({ token: LEGACY }), tenantId: TENANT, actorUserId: ACTOR, issue });
    assert.equal(result.ok && result.invitation.token, ISSUED);
  });

  it("falls back to the legacy token only while the issue RPC does not exist (PGRST202)", async () => {
    const { issue } = issueReturning({ data: null, error: { code: "PGRST202" } });
    const result = await issueInvitationDelivery({ rpcData: rpcRow({ token: LEGACY }), tenantId: TENANT, actorUserId: ACTOR, issue });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.source, "legacy_rpc");
    assert.equal(result.invitation.token, LEGACY);
  });

  it("fails closed on any other issue error, even with a legacy token", async () => {
    for (const code of ["42501", "22023", "P0002", undefined]) {
      const { issue } = issueReturning({ data: null, error: { code, message: "denied" } });
      const result = await issueInvitationDelivery({ rpcData: rpcRow({ token: LEGACY }), tenantId: TENANT, actorUserId: ACTOR, issue });
      assert.deepEqual(result, { ok: false, reason: "issue_failed", code });
    }
  });

  it("fails closed when the function is missing and there is no legacy token (post-migration payload)", async () => {
    const { issue } = issueReturning({ data: null, error: { code: "PGRST202" } });
    const result = await issueInvitationDelivery({ rpcData: rpcRow(), tenantId: TENANT, actorUserId: ACTOR, issue });
    assert.equal(result.ok, false);
  });

  it("rejects payloads of another tenant before calling issue", async () => {
    const { issue, calls } = issueReturning({ data: rpcRow({ token: ISSUED }), error: null });
    const result = await issueInvitationDelivery({
      rpcData: rpcRow({ tenant_id: "44444444-4444-4444-8444-444444444444" }),
      tenantId: TENANT,
      actorUserId: ACTOR,
      issue,
    });
    assert.deepEqual(result, { ok: false, reason: "invalid_payload" });
    assert.equal(calls.length, 0);
  });

  it("rejects an issued token bound to a different invitation, tenant, email or role", async () => {
    for (const mismatch of [
      { invitation_id: "55555555-5555-4555-8555-555555555555" },
      { tenant_id: "44444444-4444-4444-8444-444444444444" },
      { email: "otra@example.test" },
      { role: "admin" },
      { token: "not-a-token" },
    ]) {
      const { issue } = issueReturning({ data: rpcRow({ token: ISSUED, ...mismatch }), error: null });
      const result = await issueInvitationDelivery({ rpcData: rpcRow(), tenantId: TENANT, actorUserId: ACTOR, issue });
      assert.equal(result.ok, false, JSON.stringify(mismatch));
    }
  });

  it("the public HTTP body never contains the token", async () => {
    const { issue } = issueReturning({ data: rpcRow({ token: ISSUED }), error: null });
    const result = await issueInvitationDelivery({ rpcData: rpcRow(), tenantId: TENANT, actorUserId: ACTOR, issue });
    assert.ok(result.ok);
    if (!result.ok) return;
    const body = JSON.stringify(toPublicCreatedInvitation(result.invitation));
    assert.equal(body.includes(ISSUED), false);
    assert.equal(/"token"/.test(body), false);
  });

  it("maps create/resend payloads with and without token", () => {
    assert.equal(mapInvitationRecord(rpcRow())?.legacyToken, null);
    assert.equal(mapInvitationRecord(rpcRow({ token: LEGACY }))?.legacyToken, LEGACY);
    assert.equal(mapInvitationRecord({}), null);
  });
});
