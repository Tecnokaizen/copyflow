#!/bin/bash
# uso: scale.sh <n por tenant> <reps>
n=$1; reps=$2; P="psql -h /tmp/pgbench -p 54329 -U postgres -X -q -v ON_ERROR_STOP=1"
cd /tmp/pgbench/sql
$P -v n=$n -v k=5 -f load.sql
$P -c "checkpoint" >/dev/null
for v in current initplan; do
  $P -f policy_$v.sql 2>/dev/null
  ./bench.sh "$(echo $v | tr a-z A-Z) n=$n por tenant, 5 tenants, $reps reps" $reps 2>&1 | grep -v "^aaaa"
  ./explain.sh 2>&1 | grep -E "Execution Time|Seq Scan on|Bitmap Index|Index Scan" | cut -c1-140
done
