#!/usr/bin/env bash
# Runs every vitest file once, split over N local databases at the same time (the files of one part share a database).
# Usage: vitest-shards.sh [parts, default 3]. Needs the local Postgres running. Exit code 0 only if every part passed.
set -u
n=${1:-3}; out=$(mktemp -d); pids=()
for i in $(seq 1 "$n"); do
  db="hiring_dashboard_shard_$i"
  su postgres -c "psql -qAt -c \"select 1 from pg_database where datname='$db'\"" | grep -q 1 || su postgres -c "createdb -O hd $db" || exit 2
done
for i in $(seq 1 "$n"); do
  TEST_DATABASE_URL="postgres://hd:hd@localhost:5432/hiring_dashboard_shard_$i" npx vitest run --shard="$i/$n" >"$out/$i.log" 2>&1 &
  pids+=($!)
  sleep 12 # the parts change the same database role while they start
done
code=0
for i in $(seq 1 "$n"); do
  wait "${pids[$((i - 1))]}" || code=1
  echo "part $i/$n: $(grep -E '^ +(Test Files|Tests) ' "$out/$i.log" | tr -s ' ' | tr '\n' ';')"
  grep -E "FAIL|Error:" "$out/$i.log" | sort -u | head -20
done
echo "logs: $out"; exit $code
