#!/bin/bash
# pool-launch.sh — runs ON THE MINI, in the pool's folder (start-pool.sh copies it there and calls it).
# Stops the pool that was running from this folder, starts a new one detached, prints its pool.json.
set -u
cd "$(dirname "$0")"
N="${1:-5}"; LIFE="${2:-6}"; IDLE="${3:-60}"
NODE=""
for n in "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" /opt/homebrew/bin/node /usr/local/bin/node; do
  if [ -x "$n" ] && "$n" --version >/dev/null 2>&1; then NODE="$n"; break; fi
done
if [ -z "$NODE" ]; then echo "no node on the mini" >&2; exit 1; fi
if [ -f pool.pid ]; then kill "$(cat pool.pid)" 2>/dev/null || true; sleep 1; fi
rm -f pool.json
nohup "$NODE" chrome-pool.mjs "$N" "$LIFE" "$IDLE" > pool.log 2>&1 < /dev/null &
echo $! > pool.pid
for i in $(seq 1 120); do [ -s pool.json ] && break; sleep 0.5; done
if [ ! -s pool.json ]; then echo "pool did not come up:" >&2; tail -20 pool.log >&2; exit 1; fi
cat pool.json
