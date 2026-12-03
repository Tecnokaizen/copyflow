#!/bin/bash
P="psql -h /tmp/pgbench -p 54329 -U postgres -X -q -tA -v ON_ERROR_STOP=1"
$P <<SQL
begin; set local role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001', true) \gset
explain (analyze, buffers, costs off, timing off, summary on) select o.id, o.reference, o.title, o.due_at, o.created_at, (select c.name from public.clients c where c.id = o.client_id) from public.orders o left join lateral (select c2.id from public.clients c2 where c2.id=o.client_id and (c2.name ~* '.*garcia.*' or c2.company_name ~* '.*garcia.*' or c2.contact_name ~* '.*garcia.*' or c2.email ~* '.*garcia.*')) cs on true where o.tenant_id='00000000-0000-0000-0000-000000000001' and (o.reference ~* '.*garcia.*' or o.title ~* '.*garcia.*' or cs.id is not null) order by o.due_at desc nulls last, o.created_at desc, o.id limit 21;
rollback;
SQL
