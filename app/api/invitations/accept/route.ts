import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { invitationEntryUrl } from "@/lib/tenant/invitation-url";
import { parseInvitationAcceptPayload } from "@/lib/access/payload";
import { mapAcceptInvitationResult } from "@/lib/access/types";
import { mapInvitationPreview } from "@/lib/invitations/preview";
import { invitationAcceptRpcFailure } from "@/lib/invitations/accept-error";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Inicia sesión para aceptar la invitación." },
      { status: 401 }
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid value" }, { status: 400 });
  }

  const parsed = parseInvitationAcceptPayload(body);

  if (!parsed.ok) {
    return NextResponse.json({ error: "Invalid value" }, { status: 400 });
  }

  // SEC-2: validar el origen de destino ANTES de consumir el token. El slug se
  // obtiene con la vista previa (no consume ni modifica nada). Si el entorno no
  // tiene un origen fiable se corta aquí, con el token todavía pendiente.
  const { data: previewData } = await supabase.rpc("preview_tenant_invitation", {
    p_token: parsed.token,
  });
  const previewSlug = mapInvitationPreview(previewData)?.tenant?.slug ?? null;
  if (previewSlug) {
    try {
      invitationEntryUrl(previewSlug);
    } catch {
      console.error(
        "[POST /api/invitations/accept] entry origin not allowed for this environment (preflight)"
      );
      return NextResponse.json(
        { error: "No se pudo completar la invitación." },
        { status: 503 }
      );
    }
  }

  const { data, error } = await supabase.rpc("accept_tenant_invitation", {
    p_token: parsed.token,
  });

  if (error || !data) {
    console.error(
      "[POST /api/invitations/accept] accept_tenant_invitation failed",
      {
        userId: user.id,
        code: error?.code,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
      }
    );

    const failure = invitationAcceptRpcFailure(error);

    return NextResponse.json(
      {
        error: failure.error,
        ...(failure.code ? { code: failure.code } : {}),
      },
      { status: failure.status }
    );
  }

  const mapped = mapAcceptInvitationResult(data);

  if (!mapped) {
    console.error("[POST /api/invitations/accept] invalid RPC payload", {
      userId: user.id,
    });

    return NextResponse.json(
      { error: "Could not accept invitation" },
      { status: 500 }
    );
  }

  let entryUrl: string;
  try {
    entryUrl = invitationEntryUrl(mapped.tenant.slug);
  } catch {
    // Accepted, but this environment has no trusted origin: never fall back to Production.
    console.error("[POST /api/invitations/accept] entry origin not allowed for this environment");
    return NextResponse.json({ error: "No se pudo completar la invitación." }, { status: 503 });
  }

  return NextResponse.json({
    tenant: mapped.tenant,
    membership: mapped.membership,
    team_member_id: mapped.team_member_id ?? null,
    tenant_origin: entryUrl,
  });
}
