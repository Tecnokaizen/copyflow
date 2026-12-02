-- Rollback de 20261203110000_order_unarchive_balance_guard_v1.sql.
-- Elimina solo los objetos nuevos; archive_order(uuid, uuid) sigue intacta.
-- Los pedidos desarchivados mientras tanto simplemente siguen siendo editables y sus
-- filas `order.unarchived` del activity_log se conservan (histórico, no se borra).
\set ON_ERROR_STOP on

drop trigger if exists trg_orders_activity_log_unarchived on public.orders;
drop function if exists public.tg_activity_log_order_unarchived();
drop function if exists public.archive_order_v2(uuid, uuid, boolean);
drop function if exists public.unarchive_order_v1(uuid, uuid);
