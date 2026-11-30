#!/bin/bash
# remote-node.sh — run a node script of this job on the mini instead of this Mac (the Intel must stay light).
#
#   bash tools/remote-node.sh [node flags] <script.mjs | folder> [args...]
#   bash tools/remote-node.sh /Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/design/x/sweep.mjs 3333 40
#   bash tools/remote-node.sh --test /Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/test
#
# WHAT IT DOES, in order:
#   1. SYNC (under a lock, so concurrent calls never interleave): rsync to the mini, AT THE SAME ABSOLUTE PATHS,
#        <worktree>/standalone/              (without site/, dist/, node_modules, qa/, shots/, pictures, videos)  --delete
#        <worktree>/docs/pqrs-visualizations/ (the hub's engine bundle and kernel page)                  --delete
#        S/understand, S/design, S/proto     (without pictures, videos)             no --delete, --update
#      The mini has /Users/yaroslavvb -> /Users/solid, so every absolute path of this Mac that lies in those folders
#      is valid there unchanged: a script in S/design/x/ may import S/understand/facade.mjs, which may import
#      /Users/yaroslavvb/git/agf-pqrs-kernel/standalone/... by absolute path. No loader, no rewriting.
#      (The Playwright and pngjs of the Codex runtime sit at the same absolute path on both machines too.)
#   2. RUN through ~/git0/flush-util/run_remote --host mini --max-gb 4 --timeout 900, with the mini's Node 26
#      (/opt/homebrew/bin/node), in the script's own folder, output streamed back; this script's exit code is the
#      node script's (124 = the 900 s were over, 137 = over 4 GB).
#   3. FETCH BACK every file under S that the mini wrote or changed since step 2 began (rsync --update: a file that
#      is newer on this Mac is never overwritten). Write results under S, never into the worktree: files written
#      under the worktree on the mini are NOT fetched (and are deleted there by the next sync).
#
# A script that lies outside the synced folders (e.g. in a scratchpad) is copied into the call's own folder
# S/.remote/<id>/ on the mini and run there: its absolute imports work, its relative ones do not.
#
# Environment (all optional):
#   REMOTE_TIMEOUT=900  REMOTE_MAX_GB=4  seconds and GB for the whole job
#   REMOTE_NODE=/opt/homebrew/bin/node   the mini's node (the Codex runtime's v24 is at
#                                        ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node)
#   REMOTE_CWD=<absolute folder>         folder to run in (default: the script's folder)
#   REMOTE_WITH_SITE=1                   also sync the built pages (site/ folders), for a test that reads one
#   REMOTE_NOSYNC=1                      skip step 1 (a second run right after a first, nothing edited since)
#   REMOTE_QUIET=1                       no "[remote]" lines on stderr
# The script sees PQRS_WORKTREE and PQRS_S (the two roots, same strings as here) and PQRS_REMOTE=1.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
WT="$(cd "$HERE/../../.." && pwd)"
S="${PQRS_S:-/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields}"
HOST=mini
NODE_REMOTE="${REMOTE_NODE:-/opt/homebrew/bin/node}"
TIMEOUT="${REMOTE_TIMEOUT:-900}"
MAXGB="${REMOTE_MAX_GB:-4}"
RUN_REMOTE="$HOME/git0/flush-util/run_remote"
SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=8)
RSH="ssh -o BatchMode=yes -o ConnectTimeout=8"
say() { if [ -z "${REMOTE_QUIET:-}" ]; then echo "[remote] $*" >&2; fi; }

case "$WT" in /Users/yaroslavvb/*) ;; *) echo "remote-node: the worktree must lie under /Users/yaroslavvb (it is $WT)" >&2; exit 2;; esac
case "$S" in /Users/yaroslavvb/*) ;; *) echo "remote-node: S must lie under /Users/yaroslavvb (it is $S)" >&2; exit 2;; esac

# ---- arguments: node flags, then the script (or a folder, for --test), then its arguments
NODE_FLAGS=()
while [ $# -gt 0 ]; do
  case "$1" in -*) NODE_FLAGS+=("$1"); shift;; *) break;; esac
done
if [ $# -lt 1 ]; then echo "usage: remote-node.sh [node flags] <script.mjs | folder> [args...]" >&2; exit 2; fi
SCRIPT_IN="$1"; shift
if [ ! -e "$SCRIPT_IN" ]; then echo "remote-node: no such file: $SCRIPT_IN" >&2; exit 2; fi
if [ -d "$SCRIPT_IN" ]; then SCRIPT="$(cd "$SCRIPT_IN" && pwd)"; SCRIPT_DIR="$SCRIPT"
else SCRIPT_DIR="$(cd "$(dirname "$SCRIPT_IN")" && pwd)"; SCRIPT="$SCRIPT_DIR/$(basename "$SCRIPT_IN")"; fi

ID="$(date +%Y%m%d-%H%M%S)-$$-$RANDOM"
RUNDIR="$S/.remote/$ID"                      # the call's own folder on the mini (marker, a foreign script)
mkdir -p "$S/logs/remote" "$S/tools"

FOREIGN=""
case "$SCRIPT" in
  "$WT"/standalone/*|"$WT"/docs/pqrs-visualizations/*|"$S"/understand/*|"$S"/design/*|"$S"/proto/*) ;;
  *) FOREIGN=1;;
esac

# ---- 1. sync, under a lock (a folder; its owner's pid inside; a dead owner's or a 3-minute-old lock is taken over)
LOCK="$S/tools/.remote-sync.lock"
lock() {
  local t0=$SECONDS
  while ! mkdir "$LOCK" 2>/dev/null; do
    local pid age
    pid="$(cat "$LOCK/pid" 2>/dev/null || true)"
    age=$(( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || date +%s) ))
    if { [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; } || [ "$age" -gt 180 ]; then
      rm -f "${LOCK:?}/pid"; rmdir "${LOCK:?}" 2>/dev/null || true; continue
    fi
    if [ $(( SECONDS - t0 )) -gt 240 ]; then echo "remote-node: could not get the sync lock in 240 s" >&2; exit 3; fi
    sleep 0.3
  done
  echo $$ > "$LOCK/pid"
}
unlock() { rm -f "${LOCK:?}/pid"; rmdir "${LOCK:?}" 2>/dev/null || true; }

PIC_EXCLUDES=(--exclude '*.png' --exclude '*.jpg' --exclude '*.jpeg' --exclude '*.webp' --exclude '*.gif'
  --exclude '*.mp4' --exclude '*.webm' --exclude '*.mov' --exclude '.DS_Store')
t_sync=$SECONDS
if [ -z "${REMOTE_NOSYNC:-}" ]; then
  lock
  trap unlock EXIT
  ssh "${SSH_OPTS[@]}" "$HOST" "mkdir -p '$WT/standalone' '$WT/docs/pqrs-visualizations' '$S/understand' '$S/design' '$S/proto' '$RUNDIR' && \
    { [ -f '$WT/MIRROR.txt' ] || echo 'A mirror of the Intel worktree $WT (standalone/ and docs/pqrs-visualizations/ only), written by standalone/pqrs-kernel-fields/tools/remote-node.sh. Not a git checkout; safe to delete.' > '$WT/MIRROR.txt'; }"
  SITE_EXCLUDE=(--exclude 'site/'); if [ -n "${REMOTE_WITH_SITE:-}" ]; then SITE_EXCLUDE=(); fi
  rsync -a --delete -e "$RSH" "${PIC_EXCLUDES[@]}" ${SITE_EXCLUDE[@]+"${SITE_EXCLUDE[@]}"} --exclude 'dist/' --exclude 'node_modules/' \
    --exclude '.mini-pool*.json' --exclude 'qa/' --exclude 'shots/' \
    "$WT/standalone/" "$HOST:$WT/standalone/"
  rsync -a --delete -e "$RSH" "${PIC_EXCLUDES[@]}" "$WT/docs/pqrs-visualizations/" "$HOST:$WT/docs/pqrs-visualizations/"
  for d in understand design proto; do
    if [ -d "$S/$d" ]; then rsync -a --update -e "$RSH" "${PIC_EXCLUDES[@]}" "$S/$d/" "$HOST:$S/$d/"; fi
  done
  unlock
  trap - EXIT
else
  ssh "${SSH_OPTS[@]}" "$HOST" "mkdir -p '$RUNDIR'"
fi
if [ -n "$FOREIGN" ]; then
  scp -q "${SSH_OPTS[@]}" "$SCRIPT" "$HOST:$RUNDIR/$(basename "$SCRIPT")"
  SCRIPT="$RUNDIR/$(basename "$SCRIPT")"; SCRIPT_DIR="$RUNDIR"
  say "the script lies outside the synced folders: copied to $SCRIPT (relative imports will not resolve)"
fi
CWD="${REMOTE_CWD:-$SCRIPT_DIR}"
# the marker is dated one second back, so that a file written in the run's first instant is still "newer"
ssh "${SSH_OPTS[@]}" "$HOST" "/usr/bin/touch '$RUNDIR/marker' && /usr/bin/touch -A -000001 '$RUNDIR/marker'"
say "synced in $(( SECONDS - t_sync )) s; running on the $HOST: node ${NODE_FLAGS[*]:-} $SCRIPT $*  (cap ${MAXGB} GB, ${TIMEOUT} s)"

# ---- 2. run
LOG="$S/logs/remote/$ID.log"
{ echo "# $(date '+%Y-%m-%d %H:%M:%S') remote-node $ID"; echo "# node ${NODE_FLAGS[*]:-} $SCRIPT $*"; echo "# cwd $CWD"; } > "$LOG"
t_run=$SECONDS
set +e
"$RUN_REMOTE" --host "$HOST" --max-gb "$MAXGB" --timeout "$TIMEOUT" --cd "$CWD" -- \
  env PQRS_REMOTE=1 PQRS_WORKTREE="$WT" PQRS_S="$S" "$NODE_REMOTE" ${NODE_FLAGS[@]+"${NODE_FLAGS[@]}"} "$SCRIPT" "$@" 2>&1 | tee -a "$LOG"
CODE=${PIPESTATUS[0]}
set -e
echo "# exit $CODE after $(( SECONDS - t_run )) s" >> "$LOG"

# ---- 3. fetch back what the run wrote under S
LIST="$S/logs/remote/$ID.fetched"
ssh "${SSH_OPTS[@]}" "$HOST" "cd '$S' && find . -type f -newer '.remote/$ID/marker' -not -path './.remote/*' -not -name '.DS_Store' | sed 's|^\./||'" > "$LIST" || true
N=$(wc -l < "$LIST" | tr -d ' ')
if [ "$N" -gt 0 ]; then
  rsync -a --update -e "$RSH" --files-from="$LIST" "$HOST:$S/" "$S/"
fi
ssh "${SSH_OPTS[@]}" "$HOST" "rm -f '$RUNDIR/marker' '$RUNDIR/$(basename "$SCRIPT")'; rmdir '$RUNDIR' 2>/dev/null || true" || true
say "exit $CODE after $(( SECONDS - t_run )) s; $N file(s) under S newer on the mini (list: $LIST); log: $LOG"
exit "$CODE"
