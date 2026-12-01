import { INVITATION_TOKEN_RE } from "@/lib/invitations/token";
import {
  mapCreateInvitationResult,
  unwrapRpcPayload,
  type CreatedInvitationResult,
} from "@/lib/access/types";

/**
 * SEC-2: the invitation token never reaches a client. Create/resend RPCs run
 * with the user's session (authorization + RLS) and the server obtains the
 * token for the email from `issue_tenant_invitation_delivery`, which only
 * `service_role` can execute and which revalidates invitation, tenant, actor
 * and role under a row lock.
 *
 * Transition: before migration 20261129220000 the issue RPC does not exist
 * (PostgREST PGRST202) and the create/resend payload still carries a token;
 * only then the server falls back to that token. Any other issue error fails
 * closed: no email, no token.
 */

type RpcError = { code?: string; message?: string } | null;

export type IssueRpc = (
  fn: "issue_tenant_invitation_delivery",
  args: { p_invitation_id: string; p_tenant_id: string; p_actor_user_id: string }
) => PromiseLike<{ data: unknown; error: RpcError }>;

export type InvitationDelivery =
  | { ok: true; invitation: CreatedInvitationResult; source: "issued" | "legacy_rpc" }
  | { ok: false; reason: "invalid_payload" | "issue_failed"; code?: string };

const FUNCTION_NOT_FOUND = "PGRST202";

/** Maps a create/resend payload whether or not it still includes a token. */
export function mapInvitationRecord(data: unknown) {
  const record = unwrapRpcPayload(data);
  // Validate the shape with a placeholder token; the real token is attached later.
  const mapped = mapCreateInvitationResult({ ...record, token: "0".repeat(64) });
  if (!mapped) return null;
  const legacyToken =
    typeof record.token === "string" && INVITATION_TOKEN_RE.test(record.token)
      ? record.token
      : null;
  return { mapped, legacyToken };
}

export async function issueInvitationDelivery(input: {
  rpcData: unknown;
  tenantId: string;
  actorUserId: string;
  issue: IssueRpc;
}): Promise<InvitationDelivery> {
  const record = mapInvitationRecord(input.rpcData);
  if (!record || record.mapped.tenant.id !== input.tenantId) {
    return { ok: false, reason: "invalid_payload" };
  }

  const { data, error } = await input.issue("issue_tenant_invitation_delivery", {
    p_invitation_id: record.mapped.invitation.id,
    p_tenant_id: input.tenantId,
    p_actor_user_id: input.actorUserId,
  });

  if (error) {
    if (error.code === FUNCTION_NOT_FOUND && record.legacyToken) {
      return {
        ok: true,
        invitation: { ...record.mapped, token: record.legacyToken },
        source: "legacy_rpc",
      };
    }
    return { ok: false, reason: "issue_failed", code: error.code };
  }

  const issued = mapCreateInvitationResult(data);
  if (
    !issued ||
    !INVITATION_TOKEN_RE.test(issued.token) ||
    issued.invitation.id !== record.mapped.invitation.id ||
    issued.tenant.id !== input.tenantId ||
    issued.invitation.email !== record.mapped.invitation.email ||
    issued.invitation.role !== record.mapped.invitation.role
  ) {
    return { ok: false, reason: "issue_failed" };
  }

  return { ok: true, invitation: issued, source: "issued" };
}
