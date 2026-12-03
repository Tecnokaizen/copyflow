import { NextResponse } from "next/server";
import { executeArchiveOrder } from "@/lib/orders/archive-api";
import { createClient } from "@/lib/supabase/server";
import { getCurrentContext } from "@/lib/tenant/current-context";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = await getCurrentContext();
  const { id } = await params;

  if (!context) {
    return NextResponse.json(
      { error: "Unauthorized or tenant access denied" },
      { status: 403 }
    );
  }

  const supabase = await createClient();

  // ORD-03: explicit confirmation to archive with an outstanding balance. A flag
  // only; the tenant always comes from the session context, never the client.
  const confirmPendingBalance =
    new URL(request.url).searchParams.get("confirm_pending_balance") === "true";

  const result = await executeArchiveOrder({
    orderId: id,
    context,
    confirmPendingBalance,
    archiveOrder: async (args) => {
      const { data, error } = await supabase.rpc("archive_order_v2", args);
      return { data, error };
    },
  });

  if (result.status >= 400) {
    console.error("[PATCH /api/orders/:id/archive] archive_order_v2 failed", {
      tenantId: context.tenant.id,
      userId: context.user.id,
      orderId: id,
      status: result.status,
      body: result.body,
    });
  }

  return NextResponse.json(result.body, { status: result.status });
}
