// Test/evidence only. Never imported by production code.
// SUR4 E4: an order row that also carries every field the receipt must never
// print, with the witness texts of contract §10.
import { validateReceiptAmounts, type ReceiptAmounts } from "@/lib/print/receipt-amounts";

export const ALL_WITNESSES = [
  "TESTIGO-NOTAS-PEDIDO",
  "TESTIGO-NOTAS-CLIENTE",
  "TESTIGO-POSTIT-INTERNO",
  "TESTIGO-POSTIT-ANULADO",
  "TESTIGO-POSTIT-SUPRIMIDO",
  "TESTIGO-DRIVE",
  "TESTIGO-COBRO",
  "TESTIGO-IMPRIMIBLE",
];

/** A row that also carries every field the receipt must never print. */
export function witnessOrder() {
  return {
    reference: "S4C-0020",
    title: "Encuadernaciones Magerit",
    description: "<p>Tapa dura, 25 ejemplares.</p><p>Estampación en <strong>dorado</strong>.</p>",
    notes: "TESTIGO-NOTAS-PEDIDO",
    external_folder_url: "https://drive.google.com/TESTIGO-DRIVE",
    priority: "urgent",
    received_at: "2026-10-15T08:30:00.000Z",
    due_at: "2026-10-30T16:00:00.000Z",
    client: {
      name: "Cliente Uno",
      company_name: "Empresa Uno",
      email: "uno@example.test",
      phone: "600 000 001",
      notes: "TESTIGO-NOTAS-CLIENTE",
      tax_id: "B00000000",
    },
    service: { name: "Encuadernación" },
    store: { name: "Tienda Centro" },
    status: { name: "Estado privado" },
    assigned_team_member: { name: "Persona privada" },
    file_status: { name: "Estado de archivos privado" },
    order_notes: [
      { body: "TESTIGO-POSTIT-INTERNO" },
      { body: "TESTIGO-POSTIT-ANULADO" },
      { body: "TESTIGO-POSTIT-SUPRIMIDO" },
      { body: "TESTIGO-IMPRIMIBLE", visibility: "printable" },
    ],
    files: [{ original_name: "archivo-privado.pdf" }],
  };
}

export const witnessCollection = {
  ok: true,
  // Case SUR4-0217 (02/12/2026), without personal data: 643,72 − 540,87.
  total_amount: "643.72",
  paid_amount: "540.87",
  pending_amount: "102.85",
  payments: [{ id: "p", payment_method: "TESTIGO-COBRO", void_reason: "TESTIGO-COBRO", receipt: { original_name: "TESTIGO-COBRO.pdf" } }],
};

/** Validated like production does; throws if the fixture ever stops being valid. */
export function receiptAmounts(raw: unknown = witnessCollection): ReceiptAmounts {
  const result = validateReceiptAmounts(raw);
  if (result.status !== "ok") throw new Error(`fixture amounts invalid: ${result.reason}`);
  return result.amounts;
}

export const baseInput = {
  customLabels: false,
  amounts: receiptAmounts(),
  businessName: "Taller Norte",
  brandColor: "#0f3d2e",
  footer: "<p>Taller Norte · Calle Mayor 1 · 910 000 000</p>",
  timeZone: "Europe/Madrid",
  printedAt: new Date("2026-10-28T10:00:00.000Z"),
};

export const PRIVATE = ["Estado privado", "Persona privada", "Estado de archivos privado", "archivo-privado.pdf", "B00000000", "Urgente", "urgent"];
