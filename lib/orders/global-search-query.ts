/**
 * Global order search: the reads (ORD-09…ORD-12). Shared by the API route and by
 * the PostgREST harness, so the gate exercises exactly what production sends.
 *
 * Every read carries `.eq("tenant_id", tenantId)`: the policies let a member read
 * every tenant they belong to, so this filter is what keeps a search inside the
 * session tenant. The searched text is never logged.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  GLOBAL_SEARCH_CLIENT_EMBED,
  GLOBAL_SEARCH_FETCH,
  GLOBAL_SEARCH_SELECT,
  buildClientSearchOrValue,
  buildGeneralOrClause,
  buildPriorityOrClause,
  mergeSearchResults,
  needsExactReferenceRead,
  referenceEqualsRegex,
  type GlobalSearchResult,
  type GlobalSearchRow,
} from "@/lib/orders/global-search";

const ORDER_SORT = [
  ["due_at", { ascending: false, nullsFirst: false }],
  ["created_at", { ascending: false }],
  ["id", { ascending: true }],
] as const;

export type GlobalSearchOutcome =
  | { ok: true; results: GlobalSearchResult[]; hasMore: boolean }
  | { ok: false };

export async function runGlobalSearch(
  supabase: SupabaseClient,
  tenantId: string,
  q: string
): Promise<GlobalSearchOutcome> {
  const base = (select: string) => supabase.from("orders").select(select).eq("tenant_id", tenantId);
  const sorted = <T extends { order: (column: string, options: Record<string, unknown>) => T }>(query: T) =>
    ORDER_SORT.reduce((acc, [column, options]) => acc.order(column, options), query);

  // P: equal reference or equal number. G: reference, title and client.
  const priority = sorted(base(GLOBAL_SEARCH_SELECT).or(buildPriorityOrClause(q))).limit(GLOBAL_SEARCH_FETCH);
  const general = sorted(
    base(`${GLOBAL_SEARCH_SELECT}, ${GLOBAL_SEARCH_CLIENT_EMBED}`)
      .or(buildGeneralOrClause(q))
      .or(buildClientSearchOrValue(q), { referencedTable: "client_search" })
  ).limit(GLOBAL_SEARCH_FETCH);

  const [p, g] = await Promise.all([priority, general]);
  if (p.error || g.error) return { ok: false };

  const priorityRows = (p.data ?? []) as unknown as GlobalSearchRow[];
  const generalRows = (g.data ?? []) as unknown as GlobalSearchRow[];

  // P saturated without the equal reference (several prefixes with the same
  // number): one more bounded read of the reference alone, unique per tenant.
  if (needsExactReferenceRead(priorityRows, q)) {
    const exact = await base(GLOBAL_SEARCH_SELECT)
      .filter("reference", "imatch", referenceEqualsRegex(q))
      .limit(1);
    if (exact.error) return { ok: false };
    priorityRows.push(...((exact.data ?? []) as unknown as GlobalSearchRow[]));
  }

  const { results, hasMore } = mergeSearchResults(priorityRows, generalRows, q);
  return { ok: true, results, hasMore };
}
