import { NextRequest } from "next/server";
import { operationalJson } from "@/lib/http/operational-cache";
import { loadCustomerReceipt } from "@/lib/print/load-receipt";
import { loadReceiptLogo } from "@/lib/print/receipt-logo";
import { renderCustomerReceiptPdf } from "@/lib/print/receipt-pdf/render";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/team/payload";
import { requireCurrentAccess } from "@/lib/tenant/access-response";

// SUR4 E4 (contract §6, N9): the customer receipt («Resguardo»), a PDF made on
// demand for any member of the order's tenant. Never stored in R2.
export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };

function notFound() {
  return operationalJson({ error: "No se encontró el pedido" }, { status: 404 });
}

// FIN-07: static page, no scripts, no external resources, no inline styles and
// nothing of the order or the tenant, so it does not depend on the CSP.
const AMOUNTS_UNAVAILABLE_HTML = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>No se pudo generar el resguardo</title></head>
<body><h1>No se pudo generar el resguardo</h1><p>No se pudieron leer los importes del pedido. Puedes reintentar.</p><p><a href="">Reintentar</a></p></body></html>
`;

function amountsUnavailable() {
  return new Response(AMOUNTS_UNAVAILABLE_HTML, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Retry-After": "5",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const access = await requireCurrentAccess("GET /api/orders/[id]/receipt");
  if (!access.ok) return access.response;

  const { id } = await params;
  if (!isUuid(id)) return notFound();

  const supabase = await createClient();
  // The tenant comes from the session; an order of another tenant is a 404.
  const loaded = await loadCustomerReceipt(id, { supabase, tenant: access.context.tenant });
  if (loaded.status === "amounts_unavailable") return amountsUnavailable();
  if (loaded.status !== "ok") return notFound();

  let pdf: Buffer;
  try {
    pdf = await renderCustomerReceiptPdf(loaded.model, await loadReceiptLogo(loaded.logo));
  } catch {
    return operationalJson({ error: "No se pudo generar el resguardo. Puedes reintentar." }, { status: 503 });
  }

  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.length),
      "Content-Disposition": `inline; filename="${loaded.model.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
