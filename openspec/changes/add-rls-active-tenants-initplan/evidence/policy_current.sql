drop policy if exists orders_select_member on public.orders; drop policy if exists clients_select_member on public.clients;
create policy orders_select_member on public.orders for select to authenticated using (public.is_tenant_member(tenant_id));
create policy clients_select_member on public.clients for select to authenticated using (public.is_tenant_member(tenant_id));
