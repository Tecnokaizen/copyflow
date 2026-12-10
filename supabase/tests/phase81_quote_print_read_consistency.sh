#!/usr/bin/env bash
# QUO-07 (fix-quote-print-items-and-separator). Local-only test.
# 1. Volume: a draft saved with 500 lines keeps 500 rows, positions 1..500 and
#    rolled-up totals equal to the sum of the lines.
# 2. Concurrency: while a writer alternates two complete draft states with
#    save_quote_draft_v1, readers (authenticated member, under RLS) run ONE
#    statement equivalent to the print sheet's embedded read (quote header,
#    current version, its lines and their count). Every read must be entirely
#    state A or entirely state B: never header, lines and totals of different saves.
set -euo pipefail
DB_URL="${1:?usage: phase81_quote_print_read_consistency.sh <local-database-url>}"
case "$DB_URL" in postgresql://*@127.0.0.1:*/*|postgresql://*@localhost:*/*) ;; *) echo 'Local database required' >&2; exit 2;; esac
TENANT='e4810000-0000-4000-8000-000000000011'
ACTOR='e4810000-0000-4000-8000-000000000001'
QUOTE='e4810000-0000-4000-8000-000000000021'
TASK_DIR="$(mktemp -d)"
READS="${PHASE81_READS:-200}"
psql_at() { psql "$DB_URL" -v ON_ERROR_STOP=1 -qAtc "$1"; }
cleanup() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<SQL
begin;
alter table public.quote_items disable trigger quote_items_guard;
alter table public.quote_items disable trigger quote_items_rollup;
alter table public.quote_versions disable trigger quote_versions_guard;
update public.quotes set current_version_id=null,accepted_version_id=null where tenant_id='$TENANT';
delete from public.quote_items where tenant_id='$TENANT';
delete from public.quote_versions where tenant_id='$TENANT';
delete from public.tenants where id='$TENANT';
delete from auth.users where id='$ACTOR';
alter table public.quote_items enable trigger quote_items_guard;
alter table public.quote_items enable trigger quote_items_rollup;
alter table public.quote_versions enable trigger quote_versions_guard;
commit;
SQL
  rm -rf "$TASK_DIR"
}
trap cleanup EXIT
psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<SQL
insert into auth.users(id,email,raw_user_meta_data) values('$ACTOR','actor@phase81-print.test','{}');
insert into public.profiles(id,full_name) values('$ACTOR','Print actor');
insert into public.tenants(id,name,slug,active) values('$TENANT','Quote print consistency','phase81print',true);
insert into public.memberships(tenant_id,user_id,role,active) values('$TENANT','$ACTOR','owner',true);
select public.seed_quote_statuses('$TENANT');
select public.set_tenant_feature('phase81print','quotes',true,null);
SQL
as_member() {
  psql_at "begin;
  select set_config('request.jwt.claim.sub','$ACTOR',true);
  select set_config('request.jwt.claim.role','authenticated',true);
  set local role authenticated;
  $1;
  commit;" | tail -n 1
}
items_json() { # $1 prefix, $2 count, $3 unit price
  local out="[" i
  for ((i = 1; i <= $2; i++)); do
    [[ $i -gt 1 ]] && out+=","
    out+="{\"concept\":\"$1-$i\",\"quantity\":1,\"unit_price\":$3,\"tax_rate\":21}"
  done
  printf '%s]' "$out"
}
as_member "select public.create_quote_draft_v1('$TENANT','$QUOTE',null,null,null,
 '{\"title\":\"Print\",\"description\":\"Copias\",\"issue_date\":\"2026-12-10\",\"currency\":\"EUR\",\"prices_include_tax\":false}',
 '[{\"concept\":\"Inicial\",\"quantity\":1,\"unit_price\":1,\"tax_rate\":21}]',false)->>'ok'" > /dev/null
VERSION="$(psql_at "select current_version_id from public.quotes where id='$QUOTE'")"
save_draft() { # $1 contact, $2 items json
  as_member "select public.save_quote_draft_v1('$QUOTE','$VERSION',
    (select row_version from public.quote_versions where id='$VERSION'),
    jsonb_build_object('title','Print','description','Copias','issue_date','2026-12-10','currency','EUR',
      'prices_include_tax',false,'contact_name','$1','billing_name','$1 SL'),
    '$2'::jsonb)->>'ok'"
}

# 1. Volume: 500 lines.
[[ "$(save_draft 'Volumen' "$(items_json V 500 10)")" == true ]]
[[ "$(psql_at "select count(*)=500 and min(position)=1 and max(position)=500 and count(distinct position)=500
  from public.quote_items where quote_version_id='$VERSION'")" == t ]]
[[ "$(psql_at "select v.subtotal=(select sum(subtotal) from public.quote_items where quote_version_id=v.id)
  and v.total=(select sum(total) from public.quote_items where quote_version_id=v.id) and v.total=6050.00
  from public.quote_versions v where v.id='$VERSION'")" == t ]]
# The member reads the 500 lines and the same count through RLS in one statement.
[[ "$(as_member "select count(*)=500 and (select count(*) from public.quote_items i where i.quote_version_id='$VERSION')=500
  from public.quote_items where quote_version_id='$VERSION'")" == t ]]

# 2. Concurrency: state A (3 lines x 12.10 = 36.30) and state B (5 lines x 24.20 = 121.00).
ITEMS_A="$(items_json A 3 10)"
ITEMS_B="$(items_json B 5 20)"
[[ "$(save_draft 'A' "$ITEMS_A")" == true ]]
READ_SQL="select q.contact_name || '|' || q.billing_name || '|' || v.total || '|' || v.subtotal || '|' ||
    coalesce((select string_agg(i.concept, ',' order by i.position) from public.quote_items i
      where i.tenant_id=v.tenant_id and i.quote_version_id=v.id), '') || '|' ||
    (select count(*) from public.quote_items i where i.tenant_id=v.tenant_id and i.quote_version_id=v.id)
  from public.quotes q
  join public.quote_versions v on v.tenant_id=q.tenant_id and v.quote_id=q.id and v.id=q.current_version_id
  where q.id='$QUOTE' and q.tenant_id='$TENANT'"
writer() {
  local n
  for ((n = 0; n < 60; n++)); do
    if (( n % 2 == 0 )); then save_draft 'B' "$ITEMS_B" > /dev/null; else save_draft 'A' "$ITEMS_A" > /dev/null; fi
  done
}
reader() {
  local n
  for ((n = 0; n < READS / 2; n++)); do as_member "$READ_SQL" >> "$TASK_DIR/reads-$1"; done
}
writer & WRITER=$!
reader 1 & R1=$!
reader 2 & R2=$!
wait "$WRITER" "$R1" "$R2"
cat "$TASK_DIR"/reads-* > "$TASK_DIR/all"
TOTAL_READS="$(wc -l < "$TASK_DIR/all" | tr -d ' ')"
[[ "$TOTAL_READS" -ge "$READS" ]]
STATE_A='A|A SL|36.30|30.00|A-1,A-2,A-3|3'
STATE_B='B|B SL|121.00|100.00|B-1,B-2,B-3,B-4,B-5|5'
MIXED="$(grep -v -x -F -e "$STATE_A" -e "$STATE_B" "$TASK_DIR/all" | head -n 3 || true)"
if [[ -n "$MIXED" ]]; then echo "phase81 FAIL mixed reads: $MIXED" >&2; exit 1; fi
SEEN_A="$(grep -c -x -F "$STATE_A" "$TASK_DIR/all" || true)"
SEEN_B="$(grep -c -x -F "$STATE_B" "$TASK_DIR/all" || true)"
echo "phase81 quote print read consistency PASS (500 lines kept 1..500 with rolled-up totals; $TOTAL_READS concurrent single-statement reads, $SEEN_A state A, $SEEN_B state B, 0 mixed)"
