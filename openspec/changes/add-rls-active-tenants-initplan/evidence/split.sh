#!/bin/bash
# Evalúa la separación G -> G-pedidos + G-clientes (política InitPlan) y comprueba la equivalencia del top-21 fusionado.
P="psql -h /tmp/pgbench -p 54329 -U postgres -X -q -tA -v ON_ERROR_STOP=1"
reps=${1:-10}
$P -f /tmp/pgbench/sql/policy_initplan.sql 2>/dev/null
$P <<SQL
set statement_timeout='900s';
begin; set local role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001', true) \gset
create or replace function pg_temp.sel(kind text, r text) returns text language plpgsql as \$f\$
declare tail text := ' order by o.due_at desc nulls last, o.created_at desc, o.id limit 21';
        base text := 'select o.id from public.orders o ';
        t text := ' o.tenant_id=''00000000-0000-0000-0000-000000000001'' and ';
begin
  if kind = 'comb2' then
    return base || format('left join lateral (select c2.id from public.clients c2 where c2.id=o.client_id and c2.tenant_id=''00000000-0000-0000-0000-000000000001'' and (c2.name ~* %1\$L or c2.company_name ~* %1\$L or c2.contact_name ~* %1\$L or c2.email ~* %1\$L)) cs on true where', r) || t || format('(o.reference ~* %1\$L or o.title ~* %1\$L or cs.id is not null)', r) || tail;
  elsif kind = 'cli2' then
    return base || format('join public.clients c2 on c2.id=o.client_id and c2.tenant_id=o.tenant_id where', r) || t || format('(c2.name ~* %1\$L or c2.company_name ~* %1\$L or c2.contact_name ~* %1\$L or c2.email ~* %1\$L)', r) || tail;
  elsif kind = 'comb' then
    return base || format('left join lateral (select c2.id from public.clients c2 where c2.id=o.client_id and (c2.name ~* %1\$L or c2.company_name ~* %1\$L or c2.contact_name ~* %1\$L or c2.email ~* %1\$L)) cs on true where', r) || t || format('(o.reference ~* %1\$L or o.title ~* %1\$L or cs.id is not null)', r) || tail;
  elsif kind = 'ord' then
    return base || 'where' || t || format('(o.reference ~* %1\$L or o.title ~* %1\$L)', r) || tail;
  else
    return base || format('join public.clients c2 on c2.id=o.client_id where', r) || t || format('(c2.name ~* %1\$L or c2.company_name ~* %1\$L or c2.contact_name ~* %1\$L or c2.email ~* %1\$L)', r) || tail;
  end if;
end \$f\$;
do \$\$
declare terms text[] := array['garcia','calendario','zxqv','contacto lopez'];
  term text; r text; kind text; j int; t0 timestamptz; ds float8[]; out text := ''; a uuid[]; b uuid[]; c uuid[]; m uuid[];
  ok boolean;
begin
  foreach term in array terms loop
    r := '.*' || term || '.*';
    foreach kind in array array['comb','comb2','ord','cli','cli2'] loop
      ds := '{}';
      for j in 0..$reps loop
        t0 := clock_timestamp();
        execute 'select count(*) from (' || pg_temp.sel(kind, r) || ') s';
        if j>0 then ds := ds || (extract(epoch from clock_timestamp()-t0)*1000)::float8; end if;
      end loop;
      out := out || format(E'%-16s %-4s p50=%7s ms p95=%7s ms\n', term, kind, round((select percentile_cont(0.5) within group (order by d) from unnest(ds) d)::numeric,1), round((select percentile_cont(0.95) within group (order by d) from unnest(ds) d)::numeric,1));
    end loop;
    execute 'select array_agg(id) from (' || pg_temp.sel('comb', r) || ') s' into a;
    execute 'select array_agg(o.id) from (select id from public.orders where id in (' || '(' || pg_temp.sel('ord', r) || ') union all (' || pg_temp.sel('cli', r) || '))) o' into m;
    ok := true; -- se calcula abajo con SQL puro
    out := out || format(E'   equivalencia top-21 %s: %s\n', term,
      (select coalesce(array_to_string(a,',') = array_to_string((select array_agg(id) from (select o.id from public.orders o where o.id = any(m) order by o.due_at desc nulls last, o.created_at desc, o.id limit 21) z),','), a is null)));
  end loop;
  raise notice E'\n%', out;
end \$\$;
rollback;
SQL
