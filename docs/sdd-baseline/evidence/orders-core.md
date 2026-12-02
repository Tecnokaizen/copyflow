# Matriz de evidencias — `orders-core`

Spec: `openspec/specs/orders-core/spec.md` (tras archivar `baseline-orders-core-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success sobre `f3084b1` (job App: `npx tsx --test`; job Database: suites SQL del workflow). Despliegue: Vercel Production `dpl_tvKexPPaJMVBMiLoGngf5WGbz2Tp`, `READY`, mismo commit. Esquema: catálogo de Production, solo lectura, 02/12/2026.

Cobertura: **Parcial** (6 requisitos de la baseline mínima). Sin desarchivado ni aviso de saldo (OQ-20) y alta no idempotente (OQ-21): no son requisitos.

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| ORD-01 | N0 · baseline-orders-core-01 | Implementado (`f3084b1`) | Parcial: PASS en suites SQL de estados iniciales y `pedido_v2` (CI Release gate run 46917402187); sin test del 500 por falta de estado inicial | Production: app + BD | App: `POST /api/orders` (`app/api/orders/route.ts`) · BD: `order_number_counters`, `orders_unique_reference`, `tg_assign_order_reference` · Test: `supabase/tests/phase19_order_status_settings.sql`, `pedido_v2.sql` |
| ORD-02 | N0 · baseline-orders-core-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, CI Release gate run 46917402187) | Production: app + BD | App: `parseExpectedVersion`, `invalidExpectedVersionResponse` (`lib/orders/concurrency.ts`) · BD: `orders.row_version`, `bump_row_version` · Test: `lib/orders/concurrency.test.ts`, `supabase/tests/phase15_order_concurrency.sql` |
| ORD-03 | N0 · baseline-orders-core-01 | Implementado (`f3084b1`) | PASS (ídem; no terminal, replay y archivado en `archive-api.test.ts` y `phase13`/`phase14`) | Production: app + BD | App: `executeArchiveOrder` (`lib/orders/archive-api.ts`), `app/api/orders/[id]/archive/route.ts` · BD: función `archive_order` · Test: `lib/orders/archive-api.test.ts`, `supabase/tests/phase13_order_lifecycle.sql` |
| ORD-04 | N0 · baseline-orders-core-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: BD | BD: `tg_orders_lifecycle_guard` · Test: `supabase/tests/phase13_order_lifecycle.sql`, `phase58_order_rpc_integrity.sql` |
| ORD-05 | N0 · baseline-orders-core-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: BD | BD: RPC de edición con guarda solo de archivado (migración `20260917214500`, decisión E1) · Test: `supabase/tests/phase14_order_archived_immutability.sql` |
| ORD-06 | N0 · baseline-orders-core-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: app + BD | App: único `insert` en `app/api/orders/route.ts` · BD: `tg_orders_write_guard`, GRANT de columnas (migración `20261022120000`) · Test: `lib/orders/direct-write-guard.test.ts`, `supabase/tests/phase58_order_direct_write_guard.sql` |
