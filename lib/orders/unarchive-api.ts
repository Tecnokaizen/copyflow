import { mapLifecycleRpcError } from "@/lib/orders/lifecycle-rpc-error";

export type UnarchiveOrderContext = {
  tenant: { id: string; slug: string };
  user: { id: string };
};

export type UnarchiveOrderRpcResult = {
  data: { order?: unknown; replay?: boolean } | null;
  error: { code?: string; message?: string; details?: string; hint?: string } | null;
};

export function unarchiveOrderRpcArgs(orderId: string, tenantId: string) {
  return { p_order_id: orderId, p_tenant_id: tenantId };
}

/**
 * ORD-07. Context + RPC only: the tenant never comes from the client, and the
 * owner/admin restriction is enforced by the database (42501 → 403).
 */
export async function executeUnarchiveOrder(input: {
  orderId: string;
  context: UnarchiveOrderContext | null;
  unarchiveOrder: (
    args: ReturnType<typeof unarchiveOrderRpcArgs>
  ) => Promise<UnarchiveOrderRpcResult>;
}): Promise<{ status: number; body: unknown }> {
  if (!input.context) {
    return { status: 403, body: { error: "Unauthorized or tenant access denied" } };
  }

  const { data, error } = await input.unarchiveOrder(
    unarchiveOrderRpcArgs(input.orderId, input.context.tenant.id)
  );

  if (error || !data || data.order == null) {
    return mapLifecycleRpcError(error, "Could not unarchive order");
  }

  return {
    status: 200,
    body: {
      ok: true,
      tenant: input.context.tenant.slug,
      order: data.order,
      replay: data.replay === true,
    },
  };
}
