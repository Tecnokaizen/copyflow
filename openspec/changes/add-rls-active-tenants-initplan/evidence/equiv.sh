#!/bin/bash
P="psql -h /tmp/pgbench -p 54329 -U postgres -X -q -tA -v ON_ERROR_STOP=1"
T=00000000-0000-0000-0000-00000000000
# usuarios: u1 miembro activo de t1; u2: t1 y t2 activos, t3 membresía inactiva, t4 tenant inactivo; u3 sin membresía; u4 solo membresía inactiva en t1
$P <<SQL
truncate public.memberships;
update public.tenants set active = true; update public.tenants set active = false where id = '${T}4';
insert into public.memberships(tenant_id,user_id,active) values
 ('${T}1','aaaaaaaa-0000-0000-0000-000000000001',true),
 ('${T}1','aaaaaaaa-0000-0000-0000-000000000002',true),('${T}2','aaaaaaaa-0000-0000-0000-000000000002',true),('${T}3','aaaaaaaa-0000-0000-0000-000000000002',false),('${T}4','aaaaaaaa-0000-0000-0000-000000000002',true),
 ('${T}1','aaaaaaaa-0000-0000-0000-000000000004',false);
SQL
run() { # $1=policy $2=uid ('' = sin sesión)
  $P -f /tmp/pgbench/sql/policy_$1.sql 2>/dev/null
  $P <<SQL
begin; set local role authenticated; select set_config('request.jwt.claim.sub','$2', true) \gset
select string_agg(t.id::text || ':' || (select count(*) from public.orders o where o.tenant_id=t.id) || '/' || (select count(*) from public.clients c where c.tenant_id=t.id), ' ' order by t.id) from public.tenants t;
select 'total_sin_filtro_orders=' || count(*) from public.orders;
rollback;
SQL
}
ok=1
for u in "u1 aaaaaaaa-0000-0000-0000-000000000001" "u2 aaaaaaaa-0000-0000-0000-000000000002" "u3 aaaaaaaa-0000-0000-0000-000000000003" "u4 aaaaaaaa-0000-0000-0000-000000000004" "sin_sesion "; do
  set -- $u; name=$1; uid=$2
  a=$(run current "$uid" | sed 's/00000000-0000-0000-0000-00000000000/t/g'); b=$(run initplan "$uid" | sed 's/00000000-0000-0000-0000-00000000000/t/g')
  [ "$a" = "$b" ] && r=IGUAL || { r=DISTINTO; ok=0; }
  echo "$name: $r"; echo "   actual : $(echo $a | tr '\n' ' ')"; echo "   initplan: $(echo $b | tr '\n' ' ')"
done
# revocación: se desactiva la membresía de u1 y se vuelve a leer (sentencias nuevas)
$P -c "update public.memberships set active=false where user_id='aaaaaaaa-0000-0000-0000-000000000001'" >/dev/null
cnt() { $P -f /tmp/pgbench/sql/policy_$1.sql 2>/dev/null; $P <<SQL | tail -1
begin; set local role authenticated; select set_config('request.jwt.claim.sub','$2', true) \gset
select count(*) from public.orders $3;
rollback;
SQL
}
for v in current initplan; do echo "revocación u1 ($v): $(cnt $v aaaaaaaa-0000-0000-0000-000000000001 "") filas visibles"; done
# reactivación
$P -c "update public.memberships set active=true where user_id='aaaaaaaa-0000-0000-0000-000000000001'" >/dev/null
# revocación y reactivación del tenant (u2 en t2)
$P -c "update public.tenants set active=false where id='${T}2'" >/dev/null
for v in current initplan; do echo "tenant t2 desactivado, u2 ($v): $(cnt $v aaaaaaaa-0000-0000-0000-000000000002 "where tenant_id='${T}2'") filas de t2 visibles"; done
$P -c "update public.tenants set active=true where id='${T}2'" >/dev/null
echo "--- permisos de la función candidata"
$P -c "select 'anon puede ejecutar: ' || has_function_privilege('anon','public.active_tenant_ids()','execute'), 'authenticated puede ejecutar: ' || has_function_privilege('authenticated','public.active_tenant_ids()','execute'), 'security definer: ' || prosecdef, 'search_path: ' || array_to_string(proconfig, ','), 'volatilidad: ' || provolatile::text from pg_proc where proname='active_tenant_ids'"
echo "--- anon: lectura directa de orders (sin política para anon)"
$P -c "begin; set local role anon; select count(*) from public.orders; rollback;" 2>&1 | tail -1
echo "RESULTADO GLOBAL equivalencia = $([ $ok = 1 ] && echo true || echo false)"
