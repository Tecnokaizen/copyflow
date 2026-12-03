drop policy if exists orders_select_member on public.orders; drop policy if exists clients_select_member on public.clients;
create policy orders_select_member on public.orders for select to authenticated using (tenant_id = any (((select public.active_tenant_ids()))::uuid[]));
create policy clients_select_member on public.clients for select to authenticated using (tenant_id = any (((select public.active_tenant_ids()))::uuid[]));
