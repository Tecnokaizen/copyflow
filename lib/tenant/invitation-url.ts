import { SLUG_PATTERN } from "@/lib/onboarding/slug";
import {
  isLocalDevHostname,
  resolveTenantOrigin,
  TENANT_BASE_DOMAIN,
  tenantOrigin,
} from "@/lib/tenant/domains";

export type InvitationUrlEnv = Record<string, string | undefined>;

export const INVITATION_ORIGIN_ERROR = "invitation_origin_not_configured";

/** The only host below the Production suffix a Preview may use (same rule as billing returns). */
const PREVIEW_BASE_DOMAIN = `preview.${TENANT_BASE_DOMAIN}`;

export type InvitationOrigin = {
  /** Origin that goes in the email. Production: the tenant host. Preview: the branch host. */
  origin: string;
  /** `tenant=<slug>` selector, only in Preview (the proxy turns it into the tenant cookie). */
  tenantQuery: string;
  environment: "production" | "preview" | "development";
};

function fail(reason: string): never {
  throw new Error(`${INVITATION_ORIGIN_ERROR}:${reason}`);
}

/** Strict host check: DNS labels only, no port, credentials, path or Production domain. */
function isAllowedPreviewHost(host: string, env: InvitationUrlEnv): boolean {
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(host)) return false;
  let parsed: URL;
  try {
    parsed = new URL(`https://${host}`);
  } catch {
    return false;
  }
  if (parsed.hostname !== host || parsed.port || parsed.username || parsed.password) return false;
  if (host.endsWith(".vercel.app")) return true;
  // Production app / tenant domains are forbidden, except the one explicit Preview base.
  const previewBase = env.TENANT_PREVIEW_BASE_DOMAIN?.trim().toLowerCase();
  return host === PREVIEW_BASE_DOMAIN && previewBase === PREVIEW_BASE_DOMAIN;
}

/**
 * Resolves where an invitation link must point. Pure and server-configuration only:
 * never reads request headers. Fails closed (throws) for anything that is not an
 * explicitly known environment, so a test/unknown environment can never emit a
 * link to a Production host.
 *
 * - VERCEL_ENV=production: tenant host, byte-identical to the previous behaviour.
 * - VERCEL_ENV=preview: VERCEL_BRANCH_URL (Vercel system variable) if it is an
 *   allowed Preview host; otherwise throws.
 * - Local development (no VERCEL, NODE_ENV=development): `{slug}.localhost`.
 * - Absent or unknown VERCEL_ENV elsewhere: throws.
 */
export function resolveInvitationOrigin(
  tenantSlug: string,
  env: InvitationUrlEnv = process.env
): InvitationOrigin {
  if (typeof tenantSlug !== "string" || !SLUG_PATTERN.test(tenantSlug) || tenantSlug.length > 63) {
    fail("invalid_tenant_slug");
  }
  if (env.VERCEL_ENV === "production") {
    return { origin: tenantOrigin(tenantSlug), tenantQuery: "", environment: "production" };
  }
  if (env.VERCEL_ENV === "preview") {
    const host = env.VERCEL_BRANCH_URL?.trim().toLowerCase();
    if (!host || !isAllowedPreviewHost(host, env)) fail("preview_host_not_allowed");
    return {
      origin: `https://${host}`,
      tenantQuery: `tenant=${encodeURIComponent(tenantSlug)}`,
      environment: "preview",
    };
  }
  if (!env.VERCEL && !env.VERCEL_ENV && env.NODE_ENV === "development") {
    const context = { protocol: "http:", hostname: "localhost", port: env.PORT?.trim() || undefined };
    if (!isLocalDevHostname(context.hostname)) fail("invalid_local_host");
    return { origin: resolveTenantOrigin(tenantSlug, context), tenantQuery: "", environment: "development" };
  }
  return fail("environment_not_allowed");
}

/** Preflight: call before creating or rotating a token so no undeliverable invitation exists. */
export function assertInvitationOrigin(tenantSlug: string, env: InvitationUrlEnv = process.env): void {
  resolveInvitationOrigin(tenantSlug, env);
}

export function buildInvitationAcceptUrl(
  tenantSlug: string,
  token: string,
  env: InvitationUrlEnv = process.env
): string {
  const { origin, tenantQuery } = resolveInvitationOrigin(tenantSlug, env);
  const query = `${tenantQuery ? `${tenantQuery}&` : ""}token=${encodeURIComponent(token)}`;
  return `${origin}/invitations/accept?${query}`;
}

/**
 * Where the browser goes right after accepting an invitation. Production: the tenant
 * host (unchanged). Preview/development: the same trusted origin with the tenant
 * selector, never a Production host. Throws like `resolveInvitationOrigin`.
 */
export function invitationEntryUrl(tenantSlug: string, env: InvitationUrlEnv = process.env): string {
  const { origin, tenantQuery, environment } = resolveInvitationOrigin(tenantSlug, env);
  return environment === "preview" ? `${origin}/?${tenantQuery}` : origin;
}
