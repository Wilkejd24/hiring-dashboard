#!/usr/bin/env bash
# Runs each browser spec named on a database of its own, but builds the app only once: specs-alone.sh portal time-off
# Exit code 0 only if every one passed.
set -u
[ $# -gt 0 ] || { echo "Name at least one spec"; exit 2; }
for n in "$@"; do [ -f "tests/e2e/$n.spec.ts" ] || { echo "No tests/e2e/$n.spec.ts"; exit 2; }; done
cat > playwright.built.config.ts <<'C'
import config from "./playwright.config";
const server = config.webServer as { command: string };
if (!server.command.includes("npm run build && ")) throw new Error("The web server command changed: update specs-alone.sh");
export default { ...config, webServer: { ...server, command: server.command.replace("npm run build && ", "") } };
C
trap 'rm -f playwright.built.config.ts' EXIT
code=0; conf=playwright.config.ts; [ -d .next/server ] && conf=playwright.built.config.ts
for n in "$@"; do
  out=$(npx playwright test "/e2e/${n//./\\.}\\.spec\\.ts$" -c "$conf" --trace off 2>&1); c=$?
  echo "$n: exit $c, $(echo "$out" | grep -E '^ +[0-9]+ (passed|failed|skipped|did not run)' | tr -s ' ' | tr '\n' ',')"
  [ $c -eq 0 ] || { code=1; [ -n "${KEEP:-}" ] && [ -d test-results ] && cp -r test-results "$KEEP/$n"; echo "$out" | grep -vE '^\s*$' | tail -45; }
  [ -d .next/server ] && conf=playwright.built.config.ts
done
exit $code
