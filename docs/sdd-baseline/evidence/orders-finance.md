# Matriz de evidencias — `orders-finance`

Spec: `openspec/specs/orders-finance/spec.md` (tras archivar `baseline-orders-finance-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success sobre `f3084b1` (job App: `npx tsx --test`; job Database: suites SQL del workflow). Despliegue: Vercel Production `dpl_tvKexPPaJMVBMiLoGngf5WGbz2Tp`, `READY`, mismo commit. Esquema: catálogo de Production, solo lectura, 02/12/2026.

Cobertura: **Parcial** (4 requisitos de la baseline mínima). El enlace de justificante solo por quien lo subió (OQ-22) no es requisito.

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| FIN-01 | N0 · baseline-orders-finance-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, CI Release gate run 46917402187) | Production: app + BD | App: `app/api/orders/[id]/total/route.ts`, `lib/orders/collection.ts` · BD: `tg_orders_total_amount_guard`, `set_order_total_amount`, `set_order_manual_total_v1` · Test: `supabase/tests/phase46_order_total_validation.sql`, `phase52_order_total_guard.sql`, `lib/orders/total-route.test.ts` |
| FIN-02 | N0 · baseline-orders-finance-01 | Implementado (`f3084b1`) | PASS (ídem; concurrencia en `phase45_order_payments_concurrency.sh`) | Production: app + BD | App: `app/api/orders/[id]/payments/route.ts`, `lib/orders/payment-payload.ts`, `lib/orders/money.ts` · BD: función `record_order_payment` (7 argumentos), `tg_order_payments_guard` · Test: `lib/orders/payment-routes.test.ts`, `lib/orders/money.test.ts`, `supabase/tests/phase45_commercial_operations.sql` |
| FIN-03 | N0 · baseline-orders-finance-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: BD | BD: `tg_order_payment_details_guard`, `tg_order_file_receipt_guard`, `order_payment_immutable`, `payment_receipt_protected` · Test: `supabase/tests/phase46_payment_receipts.sql`, `phase46_payment_receipts_concurrency.sh` |
| FIN-04 | N0 · baseline-orders-finance-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: app + BD | App: `lib/orders/invoice.ts`, `app/api/orders/[id]/invoice/route.ts` · BD: función `change_order_invoice_v1`, CHECK `orders_invoice_delivered_requires_invoice` · Test: `lib/orders/invoice.test.ts`, `supabase/tests/phase66_order_invoice_tracking.sql` |
