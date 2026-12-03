import { mapLifecycleRpcError } from "@/lib/orders/lifecycle-rpc-error";

export type ArchiveOrderContext = {
  tenant: { id: string; slug: string };
  user: { id: string };
};

export type PendingBalance = {
  total: number | string;
  collected: number | string;
  pending: number | string;
};

export type ArchiveOrderRpcResult = {
  data:
    | {
        order?: unknown;
        replay?: boolean;
        pending_balance?: PendingBalance;
      }
    | null;
  error: {
    code?: string;
    message?: string;
    details?: string;
    hint?: string;
  } | null;
};

export function archiveOrderRpcArgs(
  orderId: string,
  tenantId: string,
  confirmPendingBalance = false
) {
  return {
    p_order_id: orderId,
    p_tenant_id: tenantId,
    p_confirm_pending_balance: confirmPendingBalance,
  };
}

export function mapArchiveOrderSuccess(
  data: { order: unknown; replay?: boolean },
  tenantSlug: string
) {
  return {
    ok: true as const,
    tenant: tenantSlug,
    order: data.order,
    replay: data.replay === true,
  };
}

/**
 * Pure archive API decision: context + RPC only.
 * Never accepts tenant_id from the client payload.
 */
export async function executeArchiveOrder(input: {
  orderId: string;
  context: ArchiveOrderContext | null;
  /** Explicit confirmation to archive an order with an outstanding balance (ORD-03). */
  confirmPendingBalance?: boolean;
  archiveOrder: (
    args: ReturnType<typeof archiveOrderRpcArgs>
  ) => Promise<ArchiveOrderRpcResult>;
}): Promise<{ status: number; body: unknown }> {
  if (!input.context) {
    return {
      status: 403,
      body: { error: "Unauthorized or tenant access denied" },
    };
  }

  const args = archiveOrderRpcArgs(
    input.orderId,
    input.context.tenant.id,
    input.confirmPendingBalance === true
  );
  const { data, error } = await input.archiveOrder(args);

  if (!error && data?.pending_balance) {
    return {
      status: 409,
      body: {
        error: "Order has an outstanding balance",
        code: "pending_balance" as const,
        pending_balance: data.pending_balance,
      },
    };
  }

  if (error || !data || data.order == null) {
    return mapLifecycleRpcError(error, "Could not archive order");
  }

  return {
    status: 200,
    body: mapArchiveOrderSuccess(
      {
        order: data.order,
        replay: data.replay,
      },
      input.context.tenant.slug
    ),
  };
}
