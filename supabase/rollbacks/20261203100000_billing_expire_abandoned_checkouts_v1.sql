-- Rollback de 20261203100000_billing_expire_abandoned_checkouts_v1.sql.
-- Solo elimina la función. Los intentos que ya pasaron a `expired` son correctos
-- (habrían caducado igual al volver a pagar el tenant) y no se revierten.
\set ON_ERROR_STOP on

drop function if exists public.expire_abandoned_checkout_attempts_v1(integer, integer);
