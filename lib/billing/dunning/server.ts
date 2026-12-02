import "server-only";

import { Resend } from "resend";

import { assertEmailConfigForResend, resolveEmailTransport } from "@/lib/email/env";
import { createAdminClient } from "@/lib/supabase/admin";

import { resolveTenantBillingAccess } from "./access-read";
import {
  DUNNING_LOG_TAG,
  dispatchDunningNotice,
  parseDunningClaim,
  runRestrictionNotices,
  webhookNoticeFor,
  type DunningNoticeDeps,
} from "./notices";

function serverDunningDeps(): DunningNoticeDeps & { listDue(limit: number): Promise<string[]> } {
  const admin = createAdminClient();
  return {
    async claim(subscriptionId, kind) {
      const { data, error } = await admin.rpc("claim_dunning_notification_v1", {
        p_subscription_id: subscriptionId,
        p_kind: kind,
      });
      if (error) {
        throw new Error(`claim_dunning_notification_v1: ${error.message}`);
      }
      return parseDunningClaim(data);
    },
    async finish(notificationId, result) {
      const { error } = await admin.rpc("finish_dunning_notification_v1", {
        p_notification_id: notificationId,
        p_sent: result.sent,
        p_provider_message_id: result.sent ? result.providerMessageId : null,
        p_error: result.sent ? null : result.error,
      });
      if (error) {
        throw new Error(`finish_dunning_notification_v1: ${error.message}`);
      }
    },
    async tenantName(tenantId) {
      const { data } = await admin.from("tenants").select("name").eq("id", tenantId).maybeSingle();
      return typeof data?.name === "string" && data.name ? data.name : "tu organización";
    },
    async send(input) {
      const transport = resolveEmailTransport();
      if (transport === "console") {
        console.info(`${DUNNING_LOG_TAG} notice (console)`, { subject: input.subject });
        return { ok: true, providerMessageId: "console" };
      }
      if (transport === "fail") {
        return { ok: false, error: "transport_fail" };
      }
      const config = assertEmailConfigForResend();
      if (!config.ok) {
        return { ok: false, error: config.reason };
      }
      const resend = new Resend(config.apiKey);
      const { data, error } = await resend.emails.send({
        from: config.from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });
      if (error || !data?.id) {
        return { ok: false, error: error?.message ?? "provider_error" };
      }
      return { ok: true, providerMessageId: data.id };
    },
    async listDue(limit) {
      const { data, error } = await admin.rpc("list_due_restriction_notices_v1", {
        p_limit: limit,
      });
      if (error) {
        throw new Error(`list_due_restriction_notices_v1: ${error.message}`);
      }
      return (Array.isArray(data) ? data : [])
        .map((row) => (row && typeof row === "object" ? (row as Record<string, unknown>).subscription_id : null))
        .filter((id): id is string => typeof id === "string");
    },
  };
}

/**
 * After a webhook sync: send the impago or service restored notice when due.
 * Never throws and never changes the webhook outcome. With enforcement off
 * the database reserves nothing and nothing is sent.
 */
export async function notifyDunningAfterSync(tenantId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const read = await resolveTenantBillingAccess(admin, tenantId);
    if (read.status !== "ok") {
      return;
    }
    const kind = webhookNoticeFor(read.access);
    if (!kind || !read.access.subscriptionId) {
      return;
    }
    const result = await dispatchDunningNotice(serverDunningDeps(), read.access.subscriptionId, kind);
    if (result.outcome !== "skipped") {
      console.info(`${DUNNING_LOG_TAG} ${kind} ${result.outcome}`, {
        tenantId,
        subscriptionId: read.access.subscriptionId,
        ...(result.outcome === "failed" ? { error: result.error } : {}),
      });
    }
  } catch (error) {
    console.error(`${DUNNING_LOG_TAG} notify after sync failed`, {
      tenantId,
      message: error instanceof Error ? error.message : "unknown",
    });
  }
}

/** Body of the daily restriction notice job (route pending, task 3.4). */
export async function runDailyRestrictionNotices(limit = 200) {
  return runRestrictionNotices(serverDunningDeps(), limit);
}
