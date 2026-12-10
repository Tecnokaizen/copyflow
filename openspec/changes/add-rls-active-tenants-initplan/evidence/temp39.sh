#!/bin/bash
# uso: temp39.sh <analyze 0|1> <temp_buffers> ; reproduce el patrón del benchmark en Staging (tablas pg_temp, 3 tenants x 50.000)
P="psql -h /tmp/pgbench -p 54329 -U postgres -X -q -tA -v ON_ERROR_STOP=1"
$P <<SQL
set statement_timeout='600s'; set temp_buffers='$2';
begin;
create temp table pc (id uuid primary key default gen_random_uuid(), tenant_id uuid not null, name text, company_name text, contact_name text, email text, phone text, notes text);
create temp table po (id uuid primary key default gen_random_uuid(), tenant_id uuid not null, reference text not null, title text not null, description text, client_id uuid, due_at timestamptz, created_at timestamptz not null default now(), notes text);
do \$\$ declare tt uuid; begin foreach tt in array array['00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003']::uuid[] loop
 insert into pc(tenant_id,name,company_name,contact_name,email,phone,notes) select tt, 'garcia lopez ' || g, case when g%3=0 then 'empresa ' || g end, 'contacto ' || g, 'c'||g||'@x.test', '6'||lpad(g::text,8,'0'), repeat('nota ',20) from generate_series(1,45000) g;
end loop; end \$\$;
create temp table cc as select tenant_id, id, row_number() over (partition by tenant_id order by id) rn from pc; create index on cc(tenant_id, rn); analyze cc;
insert into po(tenant_id,reference,title,description,client_id,due_at,notes,created_at) select cc.tenant_id, 'R-'||lpad(g::text,6,'0'), 'calendario garcia '||g, repeat('descripcion ',12), cc.id, now()+make_interval(mins=>g%100000-50000), repeat('nota ',8), now()-make_interval(mins=>g) from generate_series(1,50000) g join cc on cc.rn = 1 + g % 45000;
create index on pc(tenant_id); create index on po(tenant_id, client_id); create index on po(tenant_id, created_at desc);
$( [ "$1" = "1" ] && echo "analyze pc; analyze po;" )
create function pg_temp.active_tenants() returns uuid[] language sql stable security definer set search_path='' as \$f\$ select array['00000000-0000-0000-0000-000000000001']::uuid[] \$f\$;
alter table pg_temp.po enable row level security; alter table pg_temp.pc enable row level security;
grant select on pg_temp.po, pg_temp.pc to authenticated;
create policy s on pg_temp.po for select to authenticated using (tenant_id = any (((select pg_temp.active_tenants()))::uuid[]));
create policy s on pg_temp.pc for select to authenticated using (tenant_id = any (((select pg_temp.active_tenants()))::uuid[]));
set local role authenticated;
do \$\$ declare j int; t0 timestamptz; out text := ''; n int; begin
 for j in 1..6 loop t0 := clock_timestamp();
  select count(*) into n from (select o.id from pg_temp.po o left join lateral (select c2.id from pg_temp.pc c2 where c2.id=o.client_id and (c2.name ~* '.*garcia.*' or c2.company_name ~* '.*garcia.*' or c2.contact_name ~* '.*garcia.*' or c2.email ~* '.*garcia.*')) cs on true where o.tenant_id='00000000-0000-0000-0000-000000000001' and (o.reference ~* '.*garcia.*' or o.title ~* '.*garcia.*' or cs.id is not null) order by o.due_at desc nulls last, o.created_at desc, o.id limit 21) s;
  out := out || format('rep %s: %s ms (filas %s)  ', j, round((extract(epoch from clock_timestamp()-t0)*1000)::numeric), n); end loop;
 raise notice 'analyze=$1 temp_buffers=$2 -> %', out; end \$\$;
rollback;
SQL
