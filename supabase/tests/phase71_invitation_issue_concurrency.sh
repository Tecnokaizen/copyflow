#!/usr/bin/env bash
# SEC-2 (20261129220000): issue_tenant_invitation_delivery under real concurrent
# sessions against a LOCAL database. Every psql call is a new session; the first
# one keeps its transaction open (pg_sleep) so the second really races it.
# Resolución SDD-005 §3. Cleanup always runs.
set -euo pipefail
DB_URL="${1:?local database URL required}"
case "$DB_URL" in
  postgresql://*@127.0.0.1:*/*|postgresql://*@localhost:*/*) ;;
  *) echo 'Local database required' >&2; exit 2 ;;
esac

TENANT='e5710000-0000-4000-8000-000000000011'
OWNER='e5710000-0000-4000-8000-000000000001'
INVITEE='e5710000-0000-4000-8000-000000000002'
TASK_DIR="$(mktemp -d)"
HOLD=3

sql() { psql "$DB_URL" -v ON_ERROR_STOP=1 -qAtc "$1"; }
as_user() { # $1 actor, $2 statements (authenticated, RLS on)
  echo "begin;select set_config('request.jwt.claim.sub','$1',true);select set_config('request.jwt.claim.role','authenticated',true);set local role authenticated;$2;commit;"
}
as_service() { # $1 statements, as the server (service_role)
  echo "begin;set local role service_role;$1;commit;"
}
fail() { echo "FAIL: $*" >&2; exit 1; }
now_s() { date +%s.%N; }
elapsed_ge() { awk -v a="$1" -v b="$2" -v min="$3" 'BEGIN { exit !((b - a) >= min) }'; }
status_of() { sql "select public.preview_tenant_invitation('$1')->>'status'"; }
issue() { # $1 invitation → token (as the server, in its own session)
  sql "$(as_service "select public.issue_tenant_invitation_delivery('$1','$TENANT','$OWNER')->>'token'")" | head -1
}
new_invitation() { # $1 email → invitation id (as_user prints the two set_config values first)
  sql "$(as_user "$OWNER" "select public.create_tenant_invitation('$TENANT','$1','staff')->>'invitation_id'")" | tail -1
}
hash_of() { sql "select encode(token_hash,'hex') from public.tenant_invitations where id='$1'"; }

cleanup() {
  sql "delete from public.tenants where id='$TENANT';delete from auth.users where id in ('$OWNER','$INVITEE');" >/dev/null || true
  rm -rf "$TASK_DIR"
}
trap cleanup EXIT

sql "insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at) values
  ('$OWNER','owner@phase71.test','{}',now()),('$INVITEE','invitee@phase71.test','{}',now());
insert into public.profiles(id,full_name) values('$OWNER','Owner'),('$INVITEE','Invitee');
insert into public.tenants(id,name,slug,active) values('$TENANT','Invitation concurrency','phase71conc',true);
insert into public.memberships(tenant_id,user_id,role,active) values('$TENANT','$OWNER','owner',true);" >/dev/null

# 1. Two simultaneous issues of the same invitation: the second waits for the
#    first (FOR UPDATE), then rotates again. Exactly one token stays valid: the last.
INV1="$(new_invitation 'uno@phase71.test')"
sql "$(as_service "select public.issue_tenant_invitation_delivery('$INV1','$TENANT','$OWNER')->>'token';select pg_sleep($HOLD)")" | head -1 > "$TASK_DIR/t1a" &
first=$!
sleep 1
t0="$(now_s)"
T1B="$(issue "$INV1")"
t1="$(now_s)"
wait "$first"
T1A="$(cat "$TASK_DIR/t1a")"
[[ "$T1A" =~ ^[0-9a-f]{64}$ && "$T1B" =~ ^[0-9a-f]{64}$ ]] || fail "issue did not return two 64-hex tokens"
[[ "$T1A" != "$T1B" ]] || fail "concurrent issues returned the same token"
elapsed_ge "$t0" "$t1" 1.5 || fail "second issue did not wait for the first one's lock"
[[ "$(status_of "$T1A")" == not_found ]] || fail "first token still valid after the second rotation"
[[ "$(status_of "$T1B")" == pending ]] || fail "last issued token is not valid"
echo 'PASS: concurrent issues serialize on the invitation row; only the last token is valid'

# 2. Resend (owner, authenticated) racing a server issue: serialized; the resend
#    rotates without returning a token and the issue that commits last is valid.
INV2="$(new_invitation 'dos@phase71.test')"
sql "update public.tenant_invitations set last_sent_at = now() - interval '61 seconds' where id='$INV2'" >/dev/null
attempts_before="$(sql "select send_attempts from public.tenant_invitations where id='$INV2'")"
sql "$(as_user "$OWNER" "select public.resend_tenant_invitation('$INV2')::text;select pg_sleep($HOLD)")" > "$TASK_DIR/r2" &
resender=$!
sleep 1
t0="$(now_s)"
T2="$(issue "$INV2")"
t1="$(now_s)"
wait "$resender"
grep -q '"invitation_id"' "$TASK_DIR/r2" || fail "resend did not return its payload: $(cat "$TASK_DIR/r2")"
grep -q '"token"' "$TASK_DIR/r2" && fail "resend returned a token"
elapsed_ge "$t0" "$t1" 1.5 || fail "issue did not wait for the resend's lock"
[[ "$(status_of "$T2")" == pending ]] || fail "token issued after the resend is not valid"
[[ "$(sql "select send_attempts from public.tenant_invitations where id='$INV2'")" == "$((attempts_before + 1))" ]] || fail "resend did not count exactly one attempt"
echo 'PASS: resend and issue serialize; resend returns no token and the issue committed last is the valid one'

# 3. Acceptance racing an issue: once accepted, the issue is refused (22023) and
#    no new token exists for a used invitation.
INV3="$(new_invitation 'invitee@phase71.test')"
T3="$(issue "$INV3")"
sql "$(as_user "$INVITEE" "select public.accept_tenant_invitation('$T3')::text;select pg_sleep($HOLD)")" >/dev/null &
accepter=$!
sleep 1
hash_before="$(hash_of "$INV3")"
if out="$(issue "$INV3" 2>&1)"; then fail "issue succeeded on an invitation being accepted: $out"; fi
wait "$accepter"
grep -q 'invitation not pending' <<<"$out" || fail "issue after acceptance failed for another reason: $out"
[[ "$(sql "select status from public.tenant_invitations where id='$INV3'")" == accepted ]] || fail "invitation not accepted"
[[ "$(hash_of "$INV3")" == "$hash_before" ]] || fail "refused issue rotated the token of an accepted invitation"
[[ "$(sql "select count(*) from public.memberships where tenant_id='$TENANT' and user_id='$INVITEE' and active")" == 1 ]] || fail "acceptance did not create exactly one membership"
echo 'PASS: an issue racing an acceptance is refused; the used invitation is not re-tokenized'

# 4. A new invitation for the same email (supersedes) racing an issue of the old
#    one: the old invitation is refused once superseded.
INV4="$(new_invitation 'cuatro@phase71.test')"
sql "$(as_user "$OWNER" "select public.create_tenant_invitation('$TENANT','cuatro@phase71.test','viewer')->>'invitation_id';select pg_sleep($HOLD)")" | sed -n 3p > "$TASK_DIR/new4" &
creator=$!
sleep 1
if out="$(issue "$INV4" 2>&1)"; then fail "issue succeeded on an invitation being superseded: $out"; fi
wait "$creator"
grep -q 'invitation not pending' <<<"$out" || fail "issue of superseded invitation failed for another reason: $out"
[[ "$(sql "select status from public.tenant_invitations where id='$INV4'")" == superseded ]] || fail "old invitation not superseded"
T4="$(issue "$(cat "$TASK_DIR/new4")")"
[[ "$(status_of "$T4")" == pending ]] || fail "the new invitation cannot be issued"
echo 'PASS: an issue racing a superseding invitation is refused; the new invitation issues normally'

echo 'phase71 invitation issue concurrency: all assertions passed'
