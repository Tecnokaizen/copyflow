#!/usr/bin/env bash
# SCY-10 (change add-rls-active-tenants-initplan): ciclo de migración sobre el
# esquema completo, en una base desechable (la local de CI).
#
#   1. Reset al estado inmediatamente anterior a la migración y captura de las
#      definiciones originales (políticas completas de orders y clients, función
#      ausente, RPC de pertenencia intactas, flags de RLS).
#   2. Pruebas negativas de las precondiciones y de un fallo a mitad de
#      transacción: la migración debe abortar y no dejar ningún cambio parcial.
#   3. Aplicación por la vía real (`supabase migration up`, que registra el
#      historial) y comparación: solo cambian las dos políticas SELECT; las
#      políticas de escritura y las RPC no cambian.
#   4. phase80.
#   5. Rollback + `supabase migration repair --status reverted`: restauración
#      exacta de lo capturado en el paso 1, ausencia de la función y del
#      registro en el historial; un segundo rollback aborta sin cambios.
#   6. Reaplicación con `migration up`: estado idéntico al del paso 3.
#   7. phase80 otra vez.
#
# Uso: phase80_orders_clients_select_active_tenant_ids_cycle.sh <db-url>
# Requiere la CLI de Supabase (SUPABASE_CLI_VERSION) y una pila local iniciada.
# Los comandos de reset, aplicación y reparación del historial se pueden
# sustituir con SCY10_RESET_CMD, SCY10_UP_CMD y SCY10_REPAIR_CMD (solo para
# ensayar el script fuera de la pila de Supabase).
set -euo pipefail

DB_URL="${1:?usage: $0 <db-url>}"
VER="20261204130000"
NAME="orders_clients_select_active_tenant_ids_v1"
MIG="supabase/migrations/${VER}_${NAME}.sql"
RB="supabase/rollbacks/${VER}_${NAME}.sql"
SUITE="${SCY10_SUITE:-supabase/tests/phase80_orders_clients_select_active_tenant_ids.sql}"
CLI="npx --yes supabase@${SUPABASE_CLI_VERSION:-2.117.0}"
W="$(mktemp -d)"
trap 'rm -rf "${W}"' EXIT

PREV="$(ls supabase/migrations/*.sql | xargs -n1 basename | sed 's/_.*//' | sort | awk -v v="${VER}" '$0 < v' | tail -1)"
export PREV VER
RESET_CMD="${SCY10_RESET_CMD:-${CLI} db reset --local --no-seed --version ${PREV}}"
UP_CMD="${SCY10_UP_CMD:-${CLI} migration up --local}"
REPAIR_CMD="${SCY10_REPAIR_CMD:-${CLI} migration repair --status reverted ${VER} --local}"

fail() { echo "::error::SCY-10 cycle: $*"; exit 1; }
q() { psql "${DB_URL}" -v ON_ERROR_STOP=1 -X -q -A -t "$@"; }

snap() {
  q -c "select 'policy', c.relname, p.polname, p.polpermissive, (select array_agg(case when r = 0 then 'public' else pg_get_userbyid(r) end order by 1) from unnest(p.polroles) r), p.polcmd, coalesce(pg_get_expr(p.polqual, p.polrelid), '<NULL>'), coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '<NULL>') from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('orders', 'clients') order by 2, 3"
  q -c "select 'function', coalesce((select string_agg(p.oid::regprocedure::text || ':' || md5(p.prosrc) || ':' || pg_get_userbyid(p.proowner) || ':' || coalesce(p.proacl::text, ''), ',' order by p.oid::regprocedure::text) from pg_proc p where p.proname = 'active_tenant_ids' and p.pronamespace = 'public'::regnamespace), '<absent>')"
  q -c "select 'untouched', p.oid::regprocedure::text, md5(p.prosrc), coalesce(p.proacl::text, '') from pg_proc p where p.oid in ('public.is_tenant_member(uuid)'::regprocedure, 'public.is_active_tenant_member(uuid)'::regprocedure) order by 2"
  q -c "select 'rls', relname, relrowsecurity, relforcerowsecurity from pg_class where oid in ('public.orders'::regclass, 'public.clients'::regclass) order by 2"
}

history_count() { q -c "select count(*) from supabase_migrations.schema_migrations where version = '$1'"; }

run_suite() {
  echo "::group::phase80 ($1)"
  psql "${DB_URL}" -v ON_ERROR_STOP=1 -X -f "${SUITE}" || fail "phase80 failed ($1)"
  echo "::endgroup::"
  echo "SCY10-CYCLE: phase80 OK ($1)"
}

# neg <nombre> <sabotaje SQL> <restauración SQL> <texto esperado en el error>
neg() {
  local name="$1" sabotage="$2" restore="$3" expected="$4"
  q -c "${sabotage}" >/dev/null
  snap > "${W}/${name}.before"
  if psql "${DB_URL}" -v ON_ERROR_STOP=1 -X -q -f "${MIG}" > "${W}/${name}.out" 2> "${W}/${name}.err"; then
    cat "${W}/${name}.err"
    fail "negative '${name}': the migration did not abort"
  fi
  grep -q "${expected}" "${W}/${name}.err" || { cat "${W}/${name}.err"; fail "negative '${name}': error does not contain '${expected}'"; }
  snap > "${W}/${name}.after"
  diff -u "${W}/${name}.before" "${W}/${name}.after" || fail "negative '${name}': the rejected migration left partial changes"
  q -c "${restore}" >/dev/null
  snap > "${W}/${name}.restored"
  diff -u "${W}/orig" "${W}/${name}.restored" || fail "negative '${name}': could not restore the original state"
  echo "SCY10-NEGATIVE ${name}: aborted ($(grep -m1 'SCY-10\|lock timeout' "${W}/${name}.err" | sed 's/^psql:[^ ]* //' | cut -c1-150)); no partial changes; original restored"
}

echo "SCY10-CYCLE: base migration ${VER}; previous migration ${PREV}"

# 1. Estado anterior a la migración -------------------------------------------
echo "::group::reset to ${PREV}"
eval "${RESET_CMD}"
echo "::endgroup::"
[ "$(history_count "${PREV}")" = 1 ] || fail "history lacks ${PREV} after reset"
[ "$(history_count "${VER}")" = 0 ] || fail "history already has ${VER} after reset"
snap > "${W}/orig"
grep -q '^function|<absent>$' "${W}/orig" || fail "active_tenant_ids exists before the migration"
[ "$(grep -c '^policy|' "${W}/orig")" -ge 6 ] || fail "expected at least 6 policies on orders and clients"
[ "$(grep -c '_select_member|' "${W}/orig")" = 2 ] || fail "expected the two select_member policies"
! grep -q 'active_tenant_ids' "${W}/orig" || fail "original state already references active_tenant_ids"
echo "SCY10-CYCLE: original definitions captured ($(grep -c '^policy|' "${W}/orig") policies, function absent)"
sed -n '/^policy|/p' "${W}/orig" | cut -c1-230

# 2. Negativas ------------------------------------------------------------------
SEL_ORDERS="create policy orders_select_member on public.orders for select to authenticated using (public.is_tenant_member(tenant_id))"
SEL_CLIENTS="create policy clients_select_member on public.clients for select to authenticated using (public.is_tenant_member(tenant_id))"
neg missing-orders-policy "drop policy orders_select_member on public.orders" "${SEL_ORDERS}" "policy orders_select_member not found"
neg missing-clients-policy "drop policy clients_select_member on public.clients" "${SEL_CLIENTS}" "policy clients_select_member not found"
neg null-using-orders "drop policy orders_select_member on public.orders; create policy orders_select_member on public.orders for select to authenticated" \
  "drop policy orders_select_member on public.orders; ${SEL_ORDERS}" "has no USING expression"
neg different-definition-orders "alter policy orders_select_member on public.orders using (true)" \
  "alter policy orders_select_member on public.orders using (public.is_tenant_member(tenant_id))" "unexpected definition of orders_select_member"
neg different-definition-clients "alter policy clients_select_member on public.clients using (public.is_active_tenant_member(tenant_id))" \
  "alter policy clients_select_member on public.clients using (public.is_tenant_member(tenant_id))" "unexpected definition of clients_select_member"
neg different-roles-clients "alter policy clients_select_member on public.clients to public" \
  "alter policy clients_select_member on public.clients to authenticated" "unexpected command/type/roles of clients_select_member"
neg different-command-orders "drop policy orders_select_member on public.orders; create policy orders_select_member on public.orders for all to authenticated using (public.is_tenant_member(tenant_id))" \
  "drop policy orders_select_member on public.orders; ${SEL_ORDERS}" "unexpected command/type/roles of orders_select_member"
neg preexisting-function "create function public.active_tenant_ids() returns uuid[] language sql stable as 'select ''{}''::uuid[]'" \
  "drop function public.active_tenant_ids()" "already exists"
neg preexisting-overload "create function public.active_tenant_ids(p_unused integer) returns uuid[] language sql stable as 'select ''{}''::uuid[]'" \
  "drop function public.active_tenant_ids(integer)" "already exists"

# Fallo a mitad de la transacción: la función y la política de orders ya están
# aplicadas cuando ALTER POLICY de clients agota lock_timeout; todo debe revertirse.
snap > "${W}/lock.before"
psql "${DB_URL}" -v ON_ERROR_STOP=1 -X -q -c "begin; lock table public.clients in access exclusive mode; select pg_sleep(14); commit;" > /dev/null &
holder=$!
sleep 3
if psql "${DB_URL}" -v ON_ERROR_STOP=1 -X -q -f "${MIG}" > "${W}/lock.out" 2> "${W}/lock.err"; then
  wait "${holder}" || true
  fail "negative 'lock-timeout': the migration did not abort"
fi
wait "${holder}" || true
grep -q "lock timeout" "${W}/lock.err" || { cat "${W}/lock.err"; fail "negative 'lock-timeout': unexpected error"; }
snap > "${W}/lock.after"
diff -u "${W}/lock.before" "${W}/lock.after" || fail "negative 'lock-timeout': a mid-transaction failure left partial changes"
diff -u "${W}/orig" "${W}/lock.after" || fail "negative 'lock-timeout': state differs from the original"
echo "SCY10-NEGATIVE lock-timeout-midway: aborted ($(grep -m1 'lock timeout' "${W}/lock.err" | cut -c1-120)); function created and orders policy altered inside the transaction were rolled back; original state intact"

# 3. Aplicación por la vía real ----------------------------------------------------
echo "::group::migration up (apply)"
eval "${UP_CMD}"
echo "::endgroup::"
[ "$(history_count "${VER}")" = 1 ] || fail "history lacks ${VER} after migration up"
snap > "${W}/migrated"
grep '^function|' "${W}/migrated" | grep -q 'active_tenant_ids()' || fail "function missing after migration"
for t in orders clients; do
  grep "^policy|${t}|${t}_select_member|" "${W}/migrated" | grep -q 'active_tenant_ids' || fail "${t}_select_member does not use active_tenant_ids"
done
diff <(grep -v '_select_member|' "${W}/orig" | grep '^policy|') <(grep -v '_select_member|' "${W}/migrated" | grep '^policy|') > /dev/null \
  || fail "write policies (or other policies) changed after the migration"
diff <(grep '^untouched|\|^rls|' "${W}/orig") <(grep '^untouched|\|^rls|' "${W}/migrated") > /dev/null \
  || fail "is_tenant_member / is_active_tenant_member or the RLS flags changed"
changed="$(diff <(grep '^policy|' "${W}/orig") <(grep '^policy|' "${W}/migrated") | grep -c '^>' || true)"
[ "${changed}" = 2 ] || fail "expected exactly 2 changed policies, got ${changed}"
echo "SCY10-CYCLE: migration applied via 'migration up' (history ${VER}=1): only orders_select_member and clients_select_member changed; the other policies (full USING/WITH CHECK), is_tenant_member, is_active_tenant_member and RLS flags are identical"
grep '^policy|.*_select_member' "${W}/migrated" | cut -c1-230

# 4. phase80 ------------------------------------------------------------------------
run_suite "after migration"

# 5. Rollback ---------------------------------------------------------------------------
psql "${DB_URL}" -v ON_ERROR_STOP=1 -X -q -f "${RB}" || fail "rollback failed"
eval "${REPAIR_CMD}"
[ "$(history_count "${VER}")" = 0 ] || fail "history still has ${VER} after repair"
snap > "${W}/rolled"
diff -u "${W}/orig" "${W}/rolled" || fail "rollback did not restore the original definitions"
grep -q '^function|<absent>$' "${W}/rolled" || fail "function still exists after rollback"
echo "SCY10-CYCLE: rollback + repair: definitions identical to the originals (all policies, USING and WITH CHECK), function absent, history ${VER}=0"
if psql "${DB_URL}" -v ON_ERROR_STOP=1 -X -q -f "${RB}" > "${W}/rb2.out" 2> "${W}/rb2.err"; then
  fail "a second rollback did not abort"
fi
grep -q "rollback precondition" "${W}/rb2.err" || { cat "${W}/rb2.err"; fail "second rollback: unexpected error"; }
snap > "${W}/rolled2"
diff -u "${W}/rolled" "${W}/rolled2" || fail "the rejected second rollback changed the state"
echo "SCY10-NEGATIVE second-rollback: aborted ($(grep -m1 'SCY-10' "${W}/rb2.err" | sed 's/^psql:[^ ]* //' | cut -c1-140)); no changes"

# 6. Reaplicación ---------------------------------------------------------------------------
echo "::group::migration up (reapply)"
eval "${UP_CMD}"
echo "::endgroup::"
[ "$(history_count "${VER}")" = 1 ] || fail "history lacks ${VER} after reapplication"
snap > "${W}/reapplied"
diff -u "${W}/migrated" "${W}/reapplied" || fail "reapplied state differs from the first application"
echo "SCY10-CYCLE: reapplied via 'migration up' (history ${VER}=1): state identical to the first application"

# 7. phase80 otra vez -------------------------------------------------------------------------
run_suite "after reapplication"
echo "SCY10-CYCLE: PASS"
