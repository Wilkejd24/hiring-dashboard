#!/usr/bin/env bash
# Runs only the browser specs named, by exact file name: specs.sh portal receipts-add
# Playwright treats a bare word as a pattern over the whole path, so "home" also matches /home/user/... and runs everything.
set -eu
[ $# -gt 0 ] || { echo "Name at least one spec, e.g. specs.sh portal"; exit 2; }
args=()
for n in "$@"; do
  n=${n##*/}; n=${n%.spec.ts}
  [ -f "tests/e2e/$n.spec.ts" ] || { echo "No tests/e2e/$n.spec.ts"; exit 2; }
  args+=("/e2e/${n//./\\.}\\.spec\\.ts$")
done
files=$(npx playwright test "${args[@]}" --list 2>/dev/null | grep -oE "[a-z0-9-]+\.spec\.ts" | sort -u | wc -l)
[ "$files" -eq $# ] || { echo "Expected $# spec files, Playwright found $files"; exit 2; }
exec npx playwright test "${args[@]}" --trace off
