import { NextRequest } from "next/server";
import { operationalJson } from "@/lib/http/operational-cache";
import { parseGlobalSearchQuery } from "@/lib/orders/global-search";
import { runGlobalSearch } from "@/lib/orders/global-search-query";
import { canReadOperationalOverview } from "@/lib/orders/operational-access";
import { createClient } from "@/lib/supabase/server";
import { requireCurrentAccess, roleDeniedResponse } from "@/lib/tenant/access-response";

// ORD-09…ORD-12: global order search, by session tenant, with the caller's
// credentials (RLS). Two reads, no RPC and no migration (lib/orders/global-search-query.ts).
// The searched text is never logged nor echoed in an error: it can be a phone.
export async function GET(request: NextRequest) {
  const access = await requireCurrentAccess("GET /api/orders/search");
  if (!access.ok) return access.response;

  const { tenant, membership } = access.context;
  if (!canReadOperationalOverview(membership.role)) {
    return roleDeniedResponse("GET /api/orders/search", tenant.slug);
  }

  // Only `q` is read: a tenant (or anything else) in the request is ignored.
  const parsed = parseGlobalSearchQuery(new URL(request.url).searchParams.get("q"));
  if (!parsed.ok) {
    return operationalJson({ error: "query_too_short" }, { status: 400 });
  }

  const outcome = await runGlobalSearch(await createClient(), tenant.id, parsed.q);
  if (!outcome.ok) {
    return operationalJson({ error: "search_failed" }, { status: 500 });
  }
  return operationalJson({ results: outcome.results, has_more: outcome.hasMore });
}
