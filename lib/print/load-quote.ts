import "server-only";

import { cache } from "react";
import { printBranding } from "@/lib/print/order-document";
import { quotePrintModel } from "@/lib/print/quote-document";
import type { QuotePrintModel } from "@/lib/print/types";
import { requireQuotesAccess } from "@/lib/quotes/guard";
import { commercialStatus } from "@/lib/quotes/creation";
import { editorValues } from "@/lib/quotes/editor";
import {
  QUOTE_ITEM_SELECT,
  QUOTE_SELECT,
  QUOTE_VERSION_SELECT,
  mapQuote,
  mapQuoteItem,
  mapQuoteVersion,
  type QuoteItem,
} from "@/lib/quotes/types";
import { publicOrganizationIdentity } from "@/lib/tenant/branding";
import { isUuid } from "@/lib/team/payload";

export type QuotePrintLoad =
  | { status: "denied" }
  | { status: "not_found" }
  /** QUO-07: the version or its lines could not be read completely. */
  | { status: "unavailable" }
  | { status: "ok"; model: QuotePrintModel };

/**
 * QUO-07: the quote, its draft commercial header, its current version, the
 * lines of that version and their count, embedded through the existing
 * relationships. PostgREST answers it with ONE SQL statement, so everything
 * comes from a single snapshot: `save_quote_draft_v1` writes the quote, the
 * version and the lines in one transaction, and the sheet sees either the
 * previous save or the new one, never a mix of both.
 */
export const QUOTE_PRINT_SELECT = `${QUOTE_SELECT},
  print_version:quote_versions!quotes_current_version_fk (
    ${QUOTE_VERSION_SELECT},
    items:quote_items!quote_items_version_fk (${QUOTE_ITEM_SELECT}),
    item_count:quote_items!quote_items_version_fk (count)
  )
`;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function embeddedCount(value: unknown): number | null {
  const row = Array.isArray(value) ? record(value[0]) : record(value);
  const count = row?.count;
  return typeof count === "number" && Number.isInteger(count) && count >= 0 ? count : null;
}

/**
 * QUO-07: accept the lines only when every line of the version arrived: as many
 * as the embedded count, valid, with positions exactly 1..n. Otherwise the read
 * is treated as failed (never a sheet with fewer lines than the version holds).
 */
export function completeQuoteLines(rows: unknown, count: unknown): QuoteItem[] | null {
  if (!Array.isArray(rows)) return null;
  const expected = embeddedCount(count);
  if (expected === null || rows.length !== expected) return null;
  const items = rows.map(mapQuoteItem);
  if (items.some((item) => item === null)) return null;
  const sorted = (items as QuoteItem[]).sort((a, b) => a.position - b.position);
  return sorted.every((item, index) => item.position === index + 1) ? sorted : null;
}

export const loadQuotePrint = cache(async function loadQuotePrint(
  id: string
): Promise<QuotePrintLoad> {
  const access = await requireQuotesAccess();
  if (!access.ok) {
    return access.response.status === 404
      ? { status: "not_found" }
      : { status: "denied" };
  }

  if (!isUuid(id)) {
    return { status: "not_found" };
  }

  const tenantId = access.context.tenant.id;
  const { data, error } = await access.supabase
    .from("quotes")
    .select(QUOTE_PRINT_SELECT)
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (error) {
    return { status: "unavailable" };
  }
  if (!data) {
    return { status: "not_found" };
  }

  const quote = mapQuote(data);
  if (!quote) {
    // Unchanged from before QUO-07: a quote row that does not map is not found.
    return { status: "not_found" };
  }

  const row = data as Record<string, unknown>;
  const rawVersion = record(row.print_version);
  if (quote.current_version_id && !rawVersion) {
    return { status: "unavailable" };
  }
  const version = rawVersion ? mapQuoteVersion(rawVersion) : null;
  if (rawVersion && (!version || version.id !== quote.current_version_id)) {
    return { status: "unavailable" };
  }
  const items = rawVersion ? completeQuoteLines(rawVersion.items, rawVersion.item_count) : [];
  if (items === null) {
    return { status: "unavailable" };
  }

  // Same header rule as the editor: draft client data from the quote, prepared
  // or sent client data frozen in the version.
  const header = editorValues({ quote, current_version: version, items, versions: [] }).header;
  const snapshotName = record(rawVersion?.client_snapshot)?.name;

  // Files and branding are not versioned content: as before, a failed read
  // prints no file list or the default branding, never a wrong document.
  const [{ data: files }, { data: settings }] =
    await Promise.all([
      access.supabase
        .from("quote_files")
        .select("original_name, created_at")
        .eq("tenant_id", tenantId)
        .eq("quote_id", id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      access.supabase
        .from("tenant_settings")
        .select("business_name, branding")
        .eq("tenant_id", tenantId)
        .maybeSingle(),
    ]);

  const identity = publicOrganizationIdentity({
    businessName: settings?.business_name,
    tenantName: access.context.tenant.name,
    branding: settings?.branding,
  });

  return {
    status: "ok",
    model: quotePrintModel(
      {
        reference: quote.reference,
        statusName: commercialStatus(quote).name,
        serviceName: quote.service?.name ?? null,
        fallbackClientName:
          version && version.state !== "draft"
            ? typeof snapshotName === "string"
              ? snapshotName
              : null
            : quote.client?.name ?? null,
        version,
        header,
        items,
      },
      {
        files: (files ?? []).map((file) => file.original_name),
        branding: printBranding({
          displayName: identity.display_name,
          logoUrl: identity.logo_url,
          brandColor: identity.branding.brand_color,
        }),
      }
    ),
  };
});
