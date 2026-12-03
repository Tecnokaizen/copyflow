#!/bin/bash
# uso: bench.sh <label> <reps> ; mide P, G(común), G(medio), G(raro) con el rol authenticated y el usuario miembro del tenant 1
P="psql -h /tmp/pgbench -p 54329 -U postgres -X -q -tA -v ON_ERROR_STOP=1"
reps=${2:-30}
$P <<SQL
set statement_timeout='900s';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001', true);
do \$\$
declare
  qs text[]; names text[] := array['P','G común (garcia)','G medio (calendario)','G raro (zxqv)'];
  q text; i int; j int; t0 timestamptz; ds float8[]; n int; r text;
begin
  qs := array[
   \$q\$select o.id, o.reference, o.title, o.due_at, o.created_at, o.archived_at, (select c.name from public.clients c where c.id = o.client_id) from public.orders o where o.tenant_id='00000000-0000-0000-0000-000000000001' and (o.reference ~* '^T1-000217\$' or o.reference ~* '-0*217\$') order by o.due_at desc nulls last, o.created_at desc, o.id limit 21\$q\$,
   format(\$q\$select o.id, o.reference, o.title, o.due_at, o.created_at, o.archived_at, (select c.name from public.clients c where c.id = o.client_id) from public.orders o left join lateral (select c2.id from public.clients c2 where c2.id=o.client_id and (c2.name ~* %1\$L or c2.company_name ~* %1\$L or c2.contact_name ~* %1\$L or c2.email ~* %1\$L)) cs on true where o.tenant_id='00000000-0000-0000-0000-000000000001' and (o.reference ~* %1\$L or o.title ~* %1\$L or cs.id is not null) order by o.due_at desc nulls last, o.created_at desc, o.id limit 21\$q\$, '.*garcia.*'),
   format(\$q\$select o.id, o.reference, o.title, o.due_at, o.created_at, o.archived_at, (select c.name from public.clients c where c.id = o.client_id) from public.orders o left join lateral (select c2.id from public.clients c2 where c2.id=o.client_id and (c2.name ~* %1\$L or c2.company_name ~* %1\$L or c2.contact_name ~* %1\$L or c2.email ~* %1\$L)) cs on true where o.tenant_id='00000000-0000-0000-0000-000000000001' and (o.reference ~* %1\$L or o.title ~* %1\$L or cs.id is not null) order by o.due_at desc nulls last, o.created_at desc, o.id limit 21\$q\$, '.*calendario.*'),
   format(\$q\$select o.id, o.reference, o.title, o.due_at, o.created_at, o.archived_at, (select c.name from public.clients c where c.id = o.client_id) from public.orders o left join lateral (select c2.id from public.clients c2 where c2.id=o.client_id and (c2.name ~* %1\$L or c2.company_name ~* %1\$L or c2.contact_name ~* %1\$L or c2.email ~* %1\$L)) cs on true where o.tenant_id='00000000-0000-0000-0000-000000000001' and (o.reference ~* %1\$L or o.title ~* %1\$L or cs.id is not null) order by o.due_at desc nulls last, o.created_at desc, o.id limit 21\$q\$, '.*zxqv.*')];
  r := '';
  for i in 1..4 loop
    ds := '{}';
    for j in 0..$reps loop
      t0 := clock_timestamp();
      execute 'select count(*) from (' || qs[i] || ') s' into n;
      if j > 0 then ds := ds || (extract(epoch from clock_timestamp() - t0) * 1000)::float8; end if;
    end loop;
    r := r || format(E'%s: filas=%s p50=%s ms p95=%s ms max=%s ms\n', names[i], n,
      round((select percentile_cont(0.5) within group (order by d) from unnest(ds) d)::numeric,1),
      round((select percentile_cont(0.95) within group (order by d) from unnest(ds) d)::numeric,1),
      round((select max(d) from unnest(ds) d)::numeric,1));
  end loop;
  raise notice E'$1\n%', r;
end \$\$;
rollback;
SQL
