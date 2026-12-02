/**
 * Global order search (ORD-09…ORD-12): pure server-side logic.
 *
 * Two reads, no RPC, no migration (design.md §3):
 *   P (priority): the reference equals the query, or — for digit-only queries —
 *     the reference number equals it. Never truncates silently (limit 21).
 *   G (general): reference / title / client (name, company, contact, email,
 *     phone) through the empty embed `client_search:clients()`.
 * `mergeSearchResults` joins both and computes an exact `has_more`.
 *
 * Reuses the escape helpers of `list-search.ts`; nothing here touches the
 * database, so every rule is testable without PostgREST.
 */
import {
  escapeRegexLiteral,
  normalizeOrdersListQuery,
  quotePostgrestFilterValue,
} from "@/lib/orders/list-search";

/** Results shown per request (ORD-12). */
export const GLOBAL_SEARCH_LIMIT = 20;
/** Each read asks for one more row than shown, so saturation is detectable. */
export const GLOBAL_SEARCH_FETCH = GLOBAL_SEARCH_LIMIT + 1;
export const GLOBAL_SEARCH_MIN_LENGTH = 2;
/** Embed alias used only to filter by client. */
export const GLOBAL_SEARCH_CLIENT_EMBED = "client_search:clients()";
/** Closed select: no client phone or email leaves the database (ORD-11). */
export const GLOBAL_SEARCH_SELECT =
  "id, reference, title, due_at, created_at, archived_at, client:clients(name), status:order_statuses(name), store:stores(name)";

const PHONE_MIN_DIGITS = 4;
const PHONE_NATIONAL_MIN_DIGITS = 6;

export type GlobalSearchQuery =
  | { ok: true; q: string }
  | { ok: false; reason: "query_too_short" };

/** Trim, cap at 80 and require 2 characters (ORD-12). */
export function parseGlobalSearchQuery(raw: string | null | undefined): GlobalSearchQuery {
  const q = normalizeOrdersListQuery(raw);
  if (q.length < GLOBAL_SEARCH_MIN_LENGTH) return { ok: false, reason: "query_too_short" };
  return { ok: true, q };
}

/** Case-insensitive whole-value regex of a literal text (`reference = q`). */
export function referenceEqualsRegex(q: string): string {
  return `^${escapeRegexLiteral(q)}$`;
}

/**
 * Digit-only query → the number without leading zeros (`000217` → `217`).
 * Null when the query is not only digits or is all zeros (`0000`).
 */
export function referenceNumberOf(q: string): string | null {
  if (!/^\d+$/.test(q)) return null;
  const n = q.replace(/^0+/, "");
  return n === "" ? null : n;
}

/** `PREFIX-0217` ends with the number, with any run of zeros before it. */
export function referenceNumberRegex(n: string): string {
  return `-0*${n}$`;
}

/**
 * Top-level `or` of the priority read (P): equal reference and, for digit-only
 * queries, equal number. `217` and `000217` find `SUR4-0217`, never
 * `SUR4-10217`.
 */
export function buildPriorityOrClause(q: string): string {
  const parts = [`reference.imatch.${quotePostgrestFilterValue(referenceEqualsRegex(q))}`];
  const n = referenceNumberOf(q);
  if (n) parts.push(`reference.imatch.${quotePostgrestFilterValue(referenceNumberRegex(n))}`);
  return parts.join(",");
}

/** Regex (`imatch`) that finds the digits with anything but digits between. */
function digitsRegex(digits: string): string {
  return [...digits].join("[^0-9]*");
}

/**
 * Phone patterns (design.md §3). `normalize_client_phone` only strips what is
 * not a digit, so the query is reduced to digits and compared with separators
 * allowed between them.
 *   T1 = all the digits (4 or more).
 *   International query (leading `+` or `00`): also the digits without their
 *   first 1, 2 and 3 digits (country code), each only with 6 or more left.
 * At most 4 patterns; returned as regexes ready for `imatch`.
 */
export function buildPhonePatterns(q: string): string[] {
  const head = q.replace(/^[\s()]+/, "");
  const international = head.startsWith("+") || head.startsWith("00");
  let digits = q.replace(/\D+/g, "");
  if (international && !head.startsWith("+") && digits.startsWith("00")) digits = digits.slice(2);
  const candidates: string[] = [];
  if (digits.length >= PHONE_MIN_DIGITS) candidates.push(digits);
  if (international) {
    for (const cut of [1, 2, 3]) {
      const national = digits.slice(cut);
      if (national.length >= PHONE_NATIONAL_MIN_DIGITS) candidates.push(national);
    }
  }
  return [...new Set(candidates)].slice(0, 4).map(digitsRegex);
}

/** Case-insensitive contains regex of a literal text. */
function containsRegex(value: string): string {
  return `.*${escapeRegexLiteral(value)}.*`;
}

/** Top-level `or` of the general read (G). */
export function buildGeneralOrClause(q: string): string {
  const regex = quotePostgrestFilterValue(containsRegex(q));
  return `reference.imatch.${regex},title.imatch.${regex},client_search.not.is.null`;
}

/**
 * `or` applied to the `client_search` embed: name, company, contact and email
 * as literal text, plus the phone patterns. Applied with
 * `.or(value, { referencedTable: "client_search" })`.
 */
export function buildClientSearchOrValue(q: string): string {
  const regex = quotePostgrestFilterValue(containsRegex(q));
  const parts = ["name", "company_name", "contact_name", "email"].map((column) => `${column}.imatch.${regex}`);
  for (const pattern of buildPhonePatterns(q)) {
    parts.push(`phone.imatch.${quotePostgrestFilterValue(pattern)}`);
  }
  return parts.join(",");
}

/** A row as the search reads return it (closed select). */
export type GlobalSearchRow = {
  id: string;
  reference: string;
  title: string | null;
  due_at: string | null;
  created_at: string | null;
  archived_at: string | null;
  client?: { name?: string | null } | null;
  status?: { name?: string | null } | null;
  store?: { name?: string | null } | null;
};

/** What the API returns for each order (ORD-09, ORD-11): no phone, no email. */
export type GlobalSearchResult = {
  id: string;
  reference: string;
  title: string | null;
  client_name: string | null;
  status_name: string | null;
  store_name: string | null;
  due_at: string | null;
  archived: boolean;
};

/** 0: the reference equals the query; 1: the number equals it; 2: the rest. */
export function searchRank(reference: string, q: string): 0 | 1 | 2 {
  if (reference.toLowerCase() === q.toLowerCase()) return 0;
  const n = referenceNumberOf(q);
  if (n && new RegExp(referenceNumberRegex(n)).test(reference)) return 1;
  return 2;
}

function time(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

/** Same order the reads use: due_at desc (nulls last), created_at desc, id. */
function compareDefault(a: GlobalSearchRow, b: GlobalSearchRow): number {
  const due = time(b.due_at) - time(a.due_at);
  if (a.due_at && b.due_at && due !== 0) return due;
  if (!a.due_at !== !b.due_at) return a.due_at ? -1 : 1;
  const created = time(b.created_at) - time(a.created_at);
  if (created !== 0) return created;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function toResult(row: GlobalSearchRow): GlobalSearchResult {
  return {
    id: row.id,
    reference: row.reference,
    title: row.title ?? null,
    client_name: row.client?.name ?? null,
    status_name: row.status?.name ?? null,
    store_name: row.store?.name ?? null,
    due_at: row.due_at ?? null,
    archived: row.archived_at != null,
  };
}

/**
 * Joins the rows of P and G (ORD-10, ORD-12).
 *  - Duplicates by `id` are removed: an order read by both counts once.
 *  - Order: equal reference, equal number, then due_at desc, created_at desc, id.
 *  - Cut at `limit` (20).
 *  - `hasMore` = the union has more than `limit` distinct orders. Exact: if a
 *    read returned `limit + 1` rows those are distinct matches, so the union
 *    has at least that many; if none did, both reads are complete and the
 *    union is exactly the set of matches (design.md §3). It never depends on
 *    how a single read was limited.
 */
export function mergeSearchResults(
  p: readonly GlobalSearchRow[],
  g: readonly GlobalSearchRow[],
  q: string,
  limit: number = GLOBAL_SEARCH_LIMIT
): { results: GlobalSearchResult[]; hasMore: boolean } {
  const byId = new Map<string, GlobalSearchRow>();
  for (const row of [...p, ...g]) if (!byId.has(row.id)) byId.set(row.id, row);
  const ordered = [...byId.values()]
    .map((row) => ({ row, rank: searchRank(row.reference, q) }))
    .sort((a, b) => a.rank - b.rank || compareDefault(a.row, b.row));
  return {
    results: ordered.slice(0, limit).map(({ row }) => toResult(row)),
    hasMore: ordered.length > limit,
  };
}

/**
 * P read saturated (21 rows) and the equal reference is not among them: the
 * route needs one more bounded read of the reference alone (unique per tenant).
 */
export function needsExactReferenceRead(
  p: readonly GlobalSearchRow[],
  q: string,
  fetchLimit: number = GLOBAL_SEARCH_FETCH
): boolean {
  return p.length >= fetchLimit && !p.some((row) => searchRank(row.reference, q) === 0);
}
