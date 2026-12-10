import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import {
  QuotePrintDocument,
  QuotePrintUnavailable,
} from "@/components/print/quote-print-document";
import "@/components/print/print.css";
import { loadQuotePrint } from "@/lib/print/load-quote";

export const instant = false;

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const loaded = await loadQuotePrint(id);
  return {
    title: {
      absolute:
        loaded.status === "ok" ? loaded.model.documentTitle : "Presupuesto",
    },
  };
}

export default async function QuotePrintPage({ params }: PageProps) {
  const { id } = await params;
  const loaded = await loadQuotePrint(id);
  if (loaded.status === "denied") forbidden();
  if (loaded.status === "not_found") notFound();
  // QUO-07: recoverable error (HTTP 200): no partial document, no print
  // toolbar, no automatic printing; only a retry of the same address.
  if (loaded.status === "unavailable") {
    return <QuotePrintUnavailable retryHref={`/quotes/${encodeURIComponent(id)}/print`} />;
  }

  return <QuotePrintDocument model={loaded.model} />;
}
