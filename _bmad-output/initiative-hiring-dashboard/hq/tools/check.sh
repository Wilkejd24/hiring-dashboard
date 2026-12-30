#!/usr/bin/env bash
# check.sh <name> <sha> <spec names...>: main plus the change, every vitest file, then the named specs
S=/tmp/claude-0/s/917754089868/scratchpad; R=/home/user/hiring-dashboard; T=$R/_bmad-output/initiative-hiring-dashboard/hq/tools; W=$S/w$1; sha=$2; n=$1; shift 2
cd $R || exit 1
for x in ${sha//,/ }; do git cat-file -e $x 2>/dev/null || git fetch -q origin || { sleep 3; git fetch -q origin; } || exit 1; done
git worktree add -q --detach $W origin/main && cd $W || { echo "STOPPED: no test copy"; exit 1; }
for x in ${sha//,/ }; do git merge -q --no-edit $x || { echo "STOPPED: $x does not merge"; exit 1; }; git merge-base --is-ancestor $x HEAD || exit 1; done
echo "testing $(pwd) at $(git log -1 --format=%h), with ${sha}"
npm ci --silent 2>&1 | tail -2; node scripts/copy-pdfjs.mjs >/dev/null; pg_ctlcluster 16 main start 2>/dev/null
(npx tsc --noEmit >$S/$n.tsc 2>&1; echo "tsc $?" >>$S/$n.tsc) & (npx eslint app components data tests scripts worker.ts >$S/$n.lint 2>&1; echo "lint $?" >>$S/$n.lint) &
bash $T/vitest-shards.sh 3 2>&1 | tail -25; wait; tail -n 2 $S/$n.tsc $S/$n.lint
[ $# -gt 0 ] && PLAYWRIGHT_BROWSERS_PATH=$S/pw bash $T/specs-lanes.sh "$@" 2>&1 | tail -150
echo finished
