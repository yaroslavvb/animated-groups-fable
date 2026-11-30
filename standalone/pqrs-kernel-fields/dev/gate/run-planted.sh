#!/bin/bash
# run-planted.sh — each planted defect (tools/gate-plant.mjs) against the check that must catch it, and the control
# (the page unchanged), on the mini through tools/remote-node.sh; logs in S/build/gate/planted/<prefix>-<name>.log.
#   bash dev/gate/run-planted.sh [prefix] [only-these-names...]
#   prefix: pillows (default) or kf (planted copies of this page's own build: node tools/gate-plant.mjs --from site/index.html --name kf)
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(cd "$HERE/../.." && pwd)"
S=/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields
OUT="$S/build/gate/planted"
PREFIX="${1:-pillows}"; shift || true
mkdir -p "$OUT"
run() {   # name, then check.mjs flags
  local name="$1"; shift
  if [ "$#" -gt 0 ] && [ -n "${ONLY:-}" ] && ! echo " $ONLY " | grep -q " $name "; then return; fi
  local page="$HERE/planted/$PREFIX-${name%%:*}.html" log="$OUT/$PREFIX-${name//:/-}.log"
  echo "== $name: $page $*" > "$log"
  REMOTE_TIMEOUT=1500 REMOTE_QUIET=1 bash "$T/tools/remote-node.sh" "$HERE/check-remote.mjs" "$page" --only desktop "$@" >> "$log" 2>&1
  echo "== exit $?" >> "$log"
  echo "$name: $(grep -c '^FAIL' "$log") FAIL, $(grep -c '^ok' "$log") ok -> $log"
}
ONLY="${*:-}"
run press --checks switch
run none:switch --checks switch
run jump0-surface --checks nojump --sigs 3333
run jump25-hue --checks nojump --sigs 3333
run jump0-shift --checks nojump --sigs 3333
run none:nojump --checks nojump --sigs 3333
run reverse --checks play
run none:play --checks play
run nan --checks region
run frozen --checks region
run none:region --checks region
echo "run-planted: done $(date '+%H:%M:%S')"
