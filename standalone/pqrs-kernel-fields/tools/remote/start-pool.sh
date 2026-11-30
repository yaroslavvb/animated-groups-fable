#!/bin/bash
# start-pool.sh — (re)start this page's pool of headless Chromes on the mini and fetch its endpoints into
# tools/.mini-pool.json. Run on the Intel:
#   bash tools/remote/start-pool.sh [N=5] [lifetimeHours=6] [idleMinutes=60]
#   bash tools/remote/start-pool.sh status        is the pool alive? (exit 0 yes, 1 no) — starts nothing
# The pool lives in ~/drive.unsynced/artifacts/pqrs-kernel-fields-remote on the mini and listens on the mini's
# 127.0.0.1 only; tools/browser.mjs reaches it through an ssh tunnel per run. A restart closes the browsers that
# other agents are using at that moment: tools/browser.mjs restarts the pool by itself, and only when it is dead.
set -euo pipefail
T="$(cd "$(dirname "$0")/.." && pwd)"
R="drive.unsynced/artifacts/pqrs-kernel-fields-remote"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=8 mini)
if [ "${1:-}" = "status" ]; then
  "${SSH[@]}" "cd ~/$R 2>/dev/null && [ -s pool.json ] && kill -0 \"\$(cat pool.pid)\" 2>/dev/null && echo \"alive: pid \$(cat pool.pid)\" && tail -1 pool.log" && exit 0
  echo "no pool running"; exit 1
fi
N="${1:-5}"; LIFE="${2:-6}"; IDLE="${3:-60}"
"${SSH[@]}" "mkdir -p ~/$R"
scp -q -o BatchMode=yes "$T/remote/chrome-pool.mjs" "$T/remote/pool-launch.sh" "mini:$R/"
"${SSH[@]}" "bash ~/$R/pool-launch.sh $N $LIFE $IDLE" > "$T/.mini-pool.json.tmp"
if [ ! -s "$T/.mini-pool.json.tmp" ]; then echo "pool did not come up" >&2; rm -f "${T:?}/.mini-pool.json.tmp"; exit 1; fi
chmod 600 "$T/.mini-pool.json.tmp"
mv "$T/.mini-pool.json.tmp" "$T/.mini-pool.json"
node -e 'const p=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log("mini pool: pid", p.pid, "-", p.endpoints.length, "browsers, started", p.started)' "$T/.mini-pool.json"
