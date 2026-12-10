-- QUO-09 (add-quote-footer-center-alignment). Local/CI only. Transactional fixtures.
-- Effective server permissions at the database layer for saving the quote footer
-- with a centered paragraph: owner and admin update their tenant_settings row;
-- manager and staff update nothing (policy tenant_settings_update_owner_admin);
-- nobody updates another tenant's row.
begin;
create function pg_temp.ok(p boolean, label text) returns void language plpgsql as $$
begin if p is distinct from true then raise exception 'phase82 quote footer access: %', label; end if; end $$;
do $$
declare
  owner_a uuid := 'e4820000-0000-4000-8000-000000000001';
  admin_a uuid := 'e4820000-0000-4000-8000-000000000002';
  manager_a uuid := 'e4820000-0000-4000-8000-000000000003';
  staff_a uuid := 'e4820000-0000-4000-8000-000000000004';
  owner_b uuid := 'e4820000-0000-4000-8000-000000000005';
  ta uuid := 'e4820000-0000-4000-8000-000000000011';
  tb uuid := 'e4820000-0000-4000-8000-000000000012';
  centered text := '<p>Empresa</p><p data-text-align="center">Calle Mayor 1</p>';
  actor uuid;
  role_name text;
  n integer;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (owner_a,'owner@phase82.test','{}'),(admin_a,'admin@phase82.test','{}'),(manager_a,'manager@phase82.test','{}'),
    (staff_a,'staff@phase82.test','{}'),(owner_b,'owner-b@phase82.test','{}');
  insert into public.profiles(id, full_name) values
    (owner_a,'Owner'),(admin_a,'Admin'),(manager_a,'Manager'),(staff_a,'Staff'),(owner_b,'Owner B');
  insert into public.tenants(id,name,slug,active) values(ta,'Footer A','phase82-a',true),(tb,'Footer B','phase82-b',true);
  insert into public.memberships(tenant_id,user_id,role,active) values
    (ta,owner_a,'owner',true),(ta,admin_a,'admin',true),(ta,manager_a,'manager',true),(ta,staff_a,'staff',true),(tb,owner_b,'owner',true);
  insert into public.tenant_settings(tenant_id,business_name,branding) values(ta,'A','{}'::jsonb),(tb,'B','{}'::jsonb);

  perform set_config('request.jwt.claim.role','authenticated',true);
  for actor, role_name in select * from (values (owner_a,'owner'),(admin_a,'admin')) as allowed(id, role) loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    set local role authenticated;
    update public.tenant_settings set branding = jsonb_build_object('quote_footer', centered || role_name) where tenant_id=ta;
    get diagnostics n = row_count;
    perform pg_temp.ok(n=1, role_name || ' stores the centered footer');
    update public.tenant_settings set branding = jsonb_build_object('quote_footer', centered) where tenant_id=tb;
    get diagnostics n = row_count;
    perform pg_temp.ok(n=0, role_name || ' cannot change another tenant');
    reset role;
    perform pg_temp.ok((select branding->>'quote_footer' = centered || role_name from public.tenant_settings where tenant_id=ta), role_name || ' value stored');
  end loop;
  for actor, role_name in select * from (values (manager_a,'manager'),(staff_a,'staff')) as denied(id, role) loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    set local role authenticated;
    update public.tenant_settings set branding = jsonb_build_object('quote_footer', centered || role_name) where tenant_id=ta;
    get diagnostics n = row_count;
    perform pg_temp.ok(n=0, role_name || ' cannot store the footer');
    reset role;
    perform pg_temp.ok((select branding->>'quote_footer' = centered || 'admin' from public.tenant_settings where tenant_id=ta), role_name || ' left the stored value unchanged');
  end loop;
  perform pg_temp.ok((select branding = '{}'::jsonb from public.tenant_settings where tenant_id=tb), 'other tenant untouched');
  raise notice 'phase82 quote footer settings access PASS (owner/admin store; manager/staff and cross-tenant update nothing)';
end;
$$;
rollback;
