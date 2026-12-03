-- Rollback for 20261204130000_orders_clients_select_active_tenant_ids_v1.sql.
--
-- Restaura las dos políticas SELECT con is_tenant_member(tenant_id) y elimina
-- active_tenant_ids(). No toca datos. Las políticas se restauran ANTES de
-- eliminar la función, que de otro modo estaría referenciada.
-- Después: supabase migration repair --status reverted 20261204130000
begin;

set local lock_timeout = '5s';

alter policy orders_select_member on public.orders
  using (public.is_tenant_member(tenant_id));

alter policy clients_select_member on public.clients
  using (public.is_tenant_member(tenant_id));

drop function public.active_tenant_ids();

commit;
