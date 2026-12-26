#!/usr/bin/env bash
# Like specs-alone.sh, in two lanes at once: each has its own copy of the app, database and localhost, so the fixed
# port 3100 doesn't clash. Run it in a throwaway worktree: specs-lanes.sh portal time-off leaving
# Exit code 0 only if every spec passed.
set -u
T=$(cd "$(dirname "$0")" && pwd); W=$PWD; D=$(mktemp -d); LANES=2; export KEEP=$D/failed; mkdir -p "$KEEP"
[ $# -gt 0 ] || { echo "Name at least one spec"; exit 2; }
for n in "$@"; do [ -f "tests/e2e/$n.spec.ts" ] || { echo "No tests/e2e/$n.spec.ts"; exit 2; }; done
cat > "$D/build.mjs" <<'M'
// The build with the settings the specs' own server has.
import { spawnSync } from "node:child_process";
const { default: config } = await import(process.cwd() + "/playwright.config.ts");
process.exit(spawnSync("npm", ["run", "build"], { stdio: "inherit", env: { ...process.env, ...config.webServer.env } }).status ?? 1);
M
node --experimental-strip-types "$D/build.mjs" >"$D/build.log" 2>&1 || { tail -30 "$D/build.log"; exit 1; }
python3 "$T/bridge.py" "$D/pg.sock" 5432 & bridge=$!
trap 'kill $bridge 2>/dev/null; rm -rf "$D"/lane*' EXIT
pids=()
for ((l = 0; l < LANES; l++)); do
  mine=(); i=0
  for n in "$@"; do [ $((i++ % LANES)) -eq $l ] && mine+=("$n"); done
  [ ${#mine[@]} -gt 0 ] || continue
  cp -al "$W" "$D/lane$l" && rm -rf "$D/lane$l/.next" "$D/lane$l/.data" && cp -a "$W/.next" "$D/lane$l/.next"
  db=hiring_dashboard_e2e_lane$l
  su postgres -c "psql -qc 'DROP DATABASE IF EXISTS $db' -c 'CREATE DATABASE $db OWNER hd'"
  (cd "$D/lane$l" && E2E_DATABASE_URL="postgres://hd:hd@localhost:5432/$db" unshare -n bash -c '
    python3 -c "import fcntl,socket,struct; fcntl.ioctl(socket.socket(), 0x8914, struct.pack(\"16sh\", b\"lo\", 0x41))"
    python3 "$0/bridge.py" 5432 "$1/pg.sock" & b=$!; sleep 1; shift
    bash "$0/specs-alone.sh" "$@"; c=$?; kill $b; exit $c' "$T" "$D" "${mine[@]}") >"$D/$l.log" 2>&1 &
  pids+=($!)
done
code=0; for p in "${pids[@]}"; do wait "$p" || code=1; done
cat "$D"/[0-9]*.log
[ $code -eq 0 ] || echo "What the pages showed: $KEEP"
exit $code
