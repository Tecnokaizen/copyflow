import { tenantOrigin } from "@/lib/tenant/domains";
import { ACCOUNT_EXISTS } from "./copy";
import type { InvitationPreview } from "./preview";
import { planInvitationSignup } from "./signup-plan";

export type InvitationAcceptResult = {
  tenant: { id: string; name: string; slug: string };
  membership: { role: string; active: boolean };
  team_member_id: string | null;
};

export type InvitationSignupDeps = {
  preview: (token: string) => Promise<InvitationPreview | null>;
  createConfirmedUser: (input: {
    email: string;
    password: string;
    emailConfirm: boolean;
    name: string | null;
  }) => Promise<{ id: string }>;
  signIn: (input: { email: string; password: string }) => Promise<void>;
  accept: (token: string) => Promise<InvitationAcceptResult>;
  sendAuthEmail?: (kind: string) => Promise<void>;
  /** Post-acceptance destination. Routes pass the environment-aware resolver; default = Production tenant origin. */
  entryUrl?: (tenantSlug: string) => string;
};

export type CompleteInvitationSignupResult =
  | {
      ok: true;
      tenant_origin: string;
      membership: { role: string; active: boolean };
      team_member_id: string | null;
    }
  | { ok: false; code: string; error: string; status: number };

export async function completeInvitationSignup(
  input: {
    token: string;
    password: string;
    emailFromClient?: unknown;
  },
  deps: InvitationSignupDeps
): Promise<CompleteInvitationSignupResult> {
  const preview = await deps.preview(input.token);
  if (!preview) {
    return {
      ok: false,
      code: "INVITATION_UNAVAILABLE",
      error: "La invitación no es válida.",
      status: 404,
    };
  }

  const plan = planInvitationSignup({
    preview,
    password: input.password,
    emailFromClient: input.emailFromClient,
  });

  if (plan.action === "reject") {
    return {
      ok: false,
      code: plan.code,
      error: plan.error,
      status: plan.status,
    };
  }

  if (plan.action === "login_required") {
    return {
      ok: false,
      code: ACCOUNT_EXISTS,
      error: "Ya tienes una cuenta. Inicia sesión para continuar.",
      status: 409,
    };
  }

  // SEC-2: el origen de destino se valida ANTES de crear usuarios, abrir sesión o
  // consumir el token. Si el entorno no tiene un origen fiable (p. ej. un Preview
  // sin alias permitido) se corta aquí sin tocar ningún estado.
  const resolveEntry = deps.entryUrl ?? tenantOrigin;
  let preflightEntry: { slug: string; url: string } | null = null;
  if (preview.tenant?.slug) {
    try {
      preflightEntry = {
        slug: preview.tenant.slug,
        url: resolveEntry(preview.tenant.slug),
      };
    } catch {
      return {
        ok: false,
        code: "INVITATION_ORIGIN_NOT_CONFIGURED",
        error: "No se pudo completar la invitación.",
        status: 503,
      };
    }
  }

  // SEC-2 (D-SEC-1, estricta): una invitación nunca modifica credenciales de
  // una cuenta existente, esté confirmada o no y tenga o no organización. Si el
  // email ya tiene cuenta, Auth rechaza el alta y la persona debe iniciar sesión
  // (o recuperar su contraseña) y aceptar con POST /api/invitations/accept.
  try {
    await deps.createConfirmedUser({
      email: plan.email,
      password: plan.password,
      emailConfirm: plan.emailConfirm,
      name: plan.name,
    });
  } catch (error) {
    if (isExistingAccountError(error)) {
      return {
        ok: false,
        code: ACCOUNT_EXISTS,
        error: "Ya tienes una cuenta. Inicia sesión para continuar.",
        status: 409,
      };
    }
    throw error;
  }

  await deps.signIn({ email: plan.email, password: plan.password });

  const accepted = await deps.accept(input.token);

  return {
    ok: true,
    tenant_origin:
      preflightEntry && preflightEntry.slug === accepted.tenant.slug
        ? preflightEntry.url
        : resolveEntry(accepted.tenant.slug),
    membership: accepted.membership,
    team_member_id: accepted.team_member_id,
  };
}

const EXISTING_ACCOUNT_RE = /already been registered|already registered|user already|email_exists/i;

/** Supabase Auth error for an email that already has an account. */
export function isExistingAccountError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return (
    code === "email_exists" ||
    (typeof message === "string" && EXISTING_ACCOUNT_RE.test(message))
  );
}
