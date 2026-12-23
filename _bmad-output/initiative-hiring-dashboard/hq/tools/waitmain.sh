# usage: waitmain.sh <sha> <label>
cd /home/user/hiring-dashboard; X=repos/Wilkejd24/hiring-dashboard
for i in $(seq 1 40); do R=$(gh api "$X/actions/runs?branch=main&per_page=10" --jq "[.workflow_runs[]|select(.head_sha==\"$1\")][0].id // empty"); [ -n "$R" ] && break; sleep 15; done
[ -z "$R" ] && { echo "$2: no run found"; exit 1; }
until [ "$(gh api $X/actions/runs/$R --jq .status)" = completed ]; do sleep 30; done
echo "$2: $(gh api $X/actions/runs/$R --jq .conclusion)"; gh api $X/actions/runs/$R/jobs --jq '.jobs[]|"\(.name) \(.conclusion)"'
J=$(gh api $X/actions/runs/$R/jobs --jq '.jobs[]|select(.name|test("igrat"))|.id'); gh api $X/actions/jobs/$J/logs 2>/dev/null | sed 's/^[0-9TZ:.-]* //' | grep -E 'Pending|After' | head -3
