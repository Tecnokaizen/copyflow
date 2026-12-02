## Why

Hoy un pedido archivado no se puede recuperar y archivar no avisa si queda saldo pendiente: `archive_order` solo comprueba que el estado sea terminal y el rol (OQ-20, verificado en Production el 02/12/2026). Un archivado por error deja un pedido en solo lectura sin vuelta atrás, y un pedido con dinero por cobrar desaparece de las vistas activas sin aviso.

## What Changes

- Nuevo requisito `ORD-07`: desarchivado controlado por RPC, inicialmente solo para owner y admin, idempotente, auditado y sin tocar referencia, estado, cobros, justificantes ni historial.
- `ORD-03` se modifica: archivar un pedido con saldo pendiente exige confirmación explícita y, sin ella, responde 409 `pending_balance`.
- Migración aditiva: `unarchive_order_v1`, `archive_order_v2` (con `p_confirm_pending_balance`) y un trigger de auditoría `order.unarchived`; `archive_order` actual se conserva hasta una migración de retirada posterior a la ventana de compatibilidad.
- Cambios de aplicación: ruta `POST /api/orders/[id]/unarchive`, diálogo de confirmación de saldo al archivar y acción «Desarchivar» en la ficha.
- Suite SQL nueva `supabase/tests/phase73_order_unarchive_balance_guard.sql`, añadida al job Database de `release-gate.yml`.
- Fuera de alcance: idempotencia del alta (OQ-21) y cualquier cambio de cobros.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `orders-core`: se añade `ORD-07` y se modifica `ORD-03`.

## Impact

- Prioridad P0 · nivel **N1** (arquitecto) · clase de merge **M-C**: lleva migración de Production. La implementación, el merge y la aplicación en Production exigen autorización expresa de Ruben, independientes entre sí y de la aprobación del change.
- Requisitos afectados: ORD-03 (`MODIFIED`), ORD-07 (nuevo, `ADDED`).
- Migración (`20261202xxxxxx_order_unarchive_balance_guard_v1`, sello definitivo al abrir la PR): solo funciones y un trigger nuevos, sin cambios de esquema ni de datos. Rollback: `DROP TRIGGER` y `DROP FUNCTION` de los objetos nuevos; `archive_order` sigue intacta. Los pedidos desarchivados mientras tanto simplemente vuelven a ser editables.
- Riesgo: comparte la tabla `orders` y el trigger de ciclo de vida con el resto de pedidos; el desarchivado usa el mismo marcador `app.order_lifecycle` que `archive_order`.
- Solapes: ninguno con los carriles A y B en código ni migraciones. `docs/sdd-baseline/open-questions.md` es compartido: OQ-20 pasa a resuelta al archivar.
