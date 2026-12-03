// FIN-05/FIN-08: the amounts of the customer receipt. They come from
// order_collection_v1 (same source as the order page) and are validated on the
// RAW answer, before any normalization: a missing field is an error, never a
// null, and nothing malformed is ever turned into «Sin definir» or «—».
import type { SupabaseClient } from "@supabase/supabase-js";

export type ReceiptAmounts = {
  /** Null only when the order has no total (then `pending` is null too). */
  total: string | null;
  paid: string;
  pending: string | null;
};

export type ReceiptAmountsResult =
  | { status: "ok"; amounts: ReceiptAmounts }
  | { status: "unavailable"; reason: string };

const MONEY = /^\d+\.\d{2}$/;
const FIELDS = ["total_amount", "paid_amount", "pending_amount"] as const;

function cents(value: string): bigint {
  const [whole, fraction] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction);
}

function unavailable(reason: string): ReceiptAmountsResult {
  return { status: "unavailable", reason };
}

/** Pure: validates the raw order_collection_v1 answer (design.md §2). */
export function validateReceiptAmounts(raw: unknown): ReceiptAmountsResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return unavailable("not_an_object");
  const row = raw as Record<string, unknown>;
  if (row.ok !== true) return unavailable("not_ok");
  for (const field of FIELDS) {
    if (!Object.hasOwn(row, field)) return unavailable(`field_missing:${field}`);
  }

  const { total_amount: total, paid_amount: paid, pending_amount: pending } = row;
  if (paid === null) return unavailable("paid_null");
  if (typeof paid !== "string" || !MONEY.test(paid)) return unavailable("paid_malformed");
  if (total !== null && (typeof total !== "string" || !MONEY.test(total))) return unavailable("total_malformed");
  if (pending !== null && (typeof pending !== "string" || !MONEY.test(pending))) {
    return unavailable("pending_malformed");
  }

  if (total === null) {
    if (pending !== null) return unavailable("pending_without_total");
    return { status: "ok", amounts: { total: null, paid, pending: null } };
  }
  if (pending === null) return unavailable("pending_missing_with_total");
  if (cents(total) - cents(paid) !== cents(pending)) return unavailable("pending_incoherent");
  return { status: "ok", amounts: { total, paid, pending } };
}

/** Reads the amounts again on every call (FIN-05): no cache, no memo. */
export async function loadReceiptAmounts(
  supabase: SupabaseClient,
  orderId: string
): Promise<ReceiptAmountsResult> {
  const { data, error } = await supabase.rpc("order_collection_v1", { p_order_id: orderId });
  if (error) return unavailable("rpc_error");
  return validateReceiptAmounts(data);
}
