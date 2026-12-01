import { NextRequest, NextResponse } from "next/server";
import {
  ACCESS_ADMIN_ROLES,
  hasMembershipRole,
} from "@/lib/auth/membership-roles";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { issueInvitationDelivery } from "@/lib/invitations/delivery";
import { getCurrentContext } from "@/lib/tenant/current-context";
import { invitationAcceptUrl } from "@/lib/tenant/app-origin";
import { assertInvitationOrigin } from "@/lib/tenant/invitation-url";
import { sendTenantInvitationEmail } from "@/lib/email/send-tenant-invitation";
import { isUuid } from "@/lib/access/payload";
import {
  publicMessageForAccessRpcError,
  statusForAccessRpcError,
} from "@/lib/access/rpc-error";
import { toPublicCreatedInvitation } from "@/lib/access/types";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = await getCurrentContext();

  if (!context) {
    return NextResponse.json(
      { error: "Unauthorized or tenant access denied" },
      { status: 403 }
    );
  }

  if (!hasMembershipRole(context.membership.role, ACCESS_ADMIN_ROLES)) {
    return NextResponse.json(
      { error: "Unauthorized or tenant access denied" },
      { status: 403 }
    );
  }

  const { id } = await params;

  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid value" }, { status: 400 });
  }

  // SEC-2: the link origin is checked before any token is created or rotated, so an
  // invitation that cannot be delivered to a trusted host is never issued.
  try {
    assertInvitationOrigin(context.tenant.slug);
  } catch {
    console.error("[POST /api/team/invitations/:id/resend] invitation origin not allowed for this environment", {
      tenantId: context.tenant.id,
    });
    return NextResponse.json({ error: "Could not resend invitation" }, { status: 503 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resend_tenant_invitation", {
    p_invitation_id: id,
  });

  if (error || !data) {
    console.error(
      "[POST /api/team/invitations/:id/resend] resend_tenant_invitation failed",
      {
        tenantId: context.tenant.id,
        userId: context.user.id,
        invitationId: id,
        code: error?.code,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
      }
    );

    return NextResponse.json(
      {
        error: publicMessageForAccessRpcError(
          error?.code,
          error?.message,
          "Could not resend invitation"
        ),
      },
      { status: statusForAccessRpcError(error?.code, error?.message) }
    );
  }

  // SEC-2: the token for the email comes from a service_role-only RPC that
  // revalidates invitation, tenant, actor and role. It never reaches the client.
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("[POST /api/team/invitations/:id/resend] missing supabase secret key");
    return NextResponse.json({ error: "Could not resend invitation" }, { status: 500 });
  }

  const delivery = await issueInvitationDelivery({
    rpcData: data,
    tenantId: context.tenant.id,
    actorUserId: context.user.id,
    issue: (fn, args) => admin.rpc(fn, args),
  });

  if (!delivery.ok) {
    console.error("[POST /api/team/invitations/:id/resend] invitation delivery not issued", {
      tenantId: context.tenant.id,
      userId: context.user.id,
      reason: delivery.reason,
      code: delivery.code,
    });

    return NextResponse.json(
      { error: "Could not resend invitation" },
      { status: 500 }
    );
  }

  const mapped = delivery.invitation;

  const invitationUrl = invitationAcceptUrl(mapped.tenant.slug, mapped.token);
  const publicBody = toPublicCreatedInvitation(mapped);

  const sendResult = await sendTenantInvitationEmail({
    email: mapped.invitation.email,
    tenantName: mapped.tenant.name,
    role: mapped.invitation.role,
    invitationUrl,
    expiresAt: mapped.invitation.expires_at ?? new Date().toISOString(),
  });

  if (!sendResult.ok) {
    console.error(
      "[POST /api/team/invitations/:id/resend] email delivery failed",
      {
        invitationId: mapped.invitation.id,
        tenantId: mapped.tenant.id,
        code: sendResult.code,
        message: sendResult.message,
      }
    );

    return NextResponse.json(
      {
        error: "Invitation email could not be sent",
        code: "email_delivery_failed",
        ...publicBody,
      },
      { status: 502 }
    );
  }

  console.info("[POST /api/team/invitations/:id/resend] invitation emailed", {
    invitationId: mapped.invitation.id,
    tenantId: mapped.tenant.id,
    providerMessageId: sendResult.providerMessageId,
  });

  return NextResponse.json(publicBody);
}
