/**
 * Dunning notices to the tenant owner (BIL-18, D-3). Pure orchestration with
 * injected dependencies: the database reserves each notice
 * (`claim_dunning_notification_v1`, unique per subscription, kind and
 * episode) before anything is sent, so retries, repeated events and
 * concurrent runs send at most one email.
 */

import type { BillingAccess } from "./access-state";

export const DUNNING_NOTICE_KINDS = [
  "payment_failed",
  "restriction_imminent",
  "service_restored",
] as const;
export type DunningNoticeKind = (typeof DUNNING_NOTICE_KINDS)[number];

export const DUNNING_LOG_TAG = "[billing.dunning]";

export type DunningClaim =
  | {
      claimed: true;
      notificationId: string;
      tenantId: string;
      subscriptionId: string;
      kind: DunningNoticeKind;
      episodeStartedAt: string;
      graceEndsAt: string | null;
      recipients: string[];
    }
  | { claimed: false; reason: string };

export type DunningNoticeDeps = {
  claim(subscriptionId: string, kind: DunningNoticeKind): Promise<DunningClaim>;
  finish(
    notificationId: string,
    result: { sent: true; providerMessageId: string } | { sent: false; error: string }
  ): Promise<void>;
  tenantName(tenantId: string): Promise<string>;
  send(input: {
    to: string[];
    subject: string;
    text: string;
    html: string;
  }): Promise<{ ok: true; providerMessageId: string } | { ok: false; error: string }>;
};

export type DunningNoticeOutcome =
  | { outcome: "sent"; kind: DunningNoticeKind }
  | { outcome: "skipped"; reason: string }
  | { outcome: "failed"; error: string };

function isKind(value: unknown): value is DunningNoticeKind {
  return (
    typeof value === "string" &&
    (DUNNING_NOTICE_KINDS as readonly string[]).includes(value)
  );
}

export function parseDunningClaim(raw: unknown): DunningClaim {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { claimed: false, reason: "invalid_response" };
  }
  const r = raw as Record<string, unknown>;
  if (r.claimed !== true) {
    return { claimed: false, reason: typeof r.reason === "string" ? r.reason : "not_claimed" };
  }
  if (
    typeof r.notification_id !== "string" ||
    typeof r.tenant_id !== "string" ||
    typeof r.subscription_id !== "string" ||
    !isKind(r.kind) ||
    typeof r.episode_started_at !== "string"
  ) {
    return { claimed: false, reason: "invalid_response" };
  }
  const recipients = Array.isArray(r.recipients)
    ? r.recipients.filter((v): v is string => typeof v === "string" && v.includes("@"))
    : [];
  return {
    claimed: true,
    notificationId: r.notification_id,
    tenantId: r.tenant_id,
    subscriptionId: r.subscription_id,
    kind: r.kind,
    episodeStartedAt: r.episode_started_at,
    graceEndsAt: typeof r.grace_ends_at === "string" ? r.grace_ends_at : null,
    recipients,
  };
}

/**
 * Which notice a synced subscription may trigger from the webhook. The
 * database decides whether it is due (episode, enforcement, already sent).
 */
export function webhookNoticeFor(access: BillingAccess | null): DunningNoticeKind | null {
  if (!access || !access.enforced || !access.subscriptionId) {
    return null;
  }
  if (access.status === "past_due" || access.status === "unpaid") {
    return "payment_failed";
  }
  if (access.status === "active" || access.status === "trialing") {
    return "service_restored";
  }
  return null;
}

export function formatMadridDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "long",
    timeZone: "Europe/Madrid",
  }).format(date);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildDunningNoticeEmail(input: {
  kind: DunningNoticeKind;
  tenantName: string;
  graceEndsAt: string | null;
}): { subject: string; text: string; html: string } {
  const until = formatMadridDate(input.graceEndsAt);
  let subject: string;
  let lines: string[];
  switch (input.kind) {
    case "payment_failed":
      subject = `Gestcopy · no hemos podido cobrar la suscripción de ${input.tenantName}`;
      lines = [
        `No hemos podido cobrar la última factura de ${input.tenantName} en Gestcopy.`,
        until
          ? `Tu cuenta sigue funcionando con normalidad hasta el ${until}.`
          : "Tu cuenta sigue funcionando con normalidad durante el periodo de cortesía.",
        "Actualiza el método de pago desde Ajustes › Facturación para evitar interrupciones.",
      ];
      break;
    case "restriction_imminent":
      subject = `Gestcopy · el acceso de ${input.tenantName} quedará limitado pronto`;
      lines = [
        `El pago de ${input.tenantName} sigue pendiente.`,
        until
          ? `A partir del ${until} la cuenta pasará a modo lectura: podrás consultar y exportar tus datos, pero no crear ni editar pedidos.`
          : "Pronto la cuenta pasará a modo lectura: podrás consultar y exportar tus datos, pero no crear ni editar pedidos.",
        "Ningún dato se borrará. Regulariza el pago desde Ajustes › Facturación.",
      ];
      break;
    case "service_restored":
      subject = `Gestcopy · servicio restablecido para ${input.tenantName}`;
      lines = [
        `Hemos recibido el pago de ${input.tenantName}.`,
        "La cuenta vuelve a funcionar con normalidad. Gracias.",
      ];
      break;
  }
  const text = [...lines, "", "Gestcopy"].join("\n");
  const html = `<!DOCTYPE html>
<html lang="es">
<body style="font-family: system-ui, sans-serif; line-height: 1.5; color: #111;">
${lines.map((line) => `  <p>${escapeHtml(line)}</p>`).join("\n")}
  <p style="color:#555;font-size:14px;">Gestcopy</p>
</body>
</html>`;
  return { subject, text, html };
}

/** Reserve, send and record one notice. Never throws. */
export async function dispatchDunningNotice(
  deps: DunningNoticeDeps,
  subscriptionId: string,
  kind: DunningNoticeKind
): Promise<DunningNoticeOutcome> {
  let claim: DunningClaim;
  try {
    claim = await deps.claim(subscriptionId, kind);
  } catch (error) {
    return { outcome: "failed", error: error instanceof Error ? error.message : "claim_failed" };
  }
  if (!claim.claimed) {
    return { outcome: "skipped", reason: claim.reason };
  }

  try {
    if (claim.recipients.length === 0) {
      await deps.finish(claim.notificationId, { sent: false, error: "no_owner_email" });
      return { outcome: "failed", error: "no_owner_email" };
    }
    const tenantName = await deps.tenantName(claim.tenantId);
    const email = buildDunningNoticeEmail({
      kind: claim.kind,
      tenantName,
      graceEndsAt: claim.graceEndsAt,
    });
    const sent = await deps.send({ to: claim.recipients, ...email });
    if (!sent.ok) {
      await deps.finish(claim.notificationId, { sent: false, error: sent.error });
      return { outcome: "failed", error: sent.error };
    }
    await deps.finish(claim.notificationId, { sent: true, providerMessageId: sent.providerMessageId });
    return { outcome: "sent", kind: claim.kind };
  } catch (error) {
    const message = error instanceof Error ? error.message : "send_failed";
    try {
      await deps.finish(claim.notificationId, { sent: false, error: message });
    } catch {
      // The row stays claimed; the daily job reports it.
    }
    return { outcome: "failed", error: message };
  }
}

/** Daily job body: one restriction notice per due subscription. */
export async function runRestrictionNotices(
  deps: DunningNoticeDeps & { listDue(limit: number): Promise<string[]> },
  limit = 200
): Promise<{ due: number; sent: number; skipped: number; failed: number }> {
  const due = await deps.listDue(limit);
  const summary = { due: due.length, sent: 0, skipped: 0, failed: 0 };
  for (const subscriptionId of due) {
    const result = await dispatchDunningNotice(deps, subscriptionId, "restriction_imminent");
    if (result.outcome === "sent") summary.sent += 1;
    else if (result.outcome === "skipped") summary.skipped += 1;
    else summary.failed += 1;
  }
  return summary;
}
