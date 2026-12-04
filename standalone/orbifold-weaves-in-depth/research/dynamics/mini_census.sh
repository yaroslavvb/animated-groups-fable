#!/bin/bash
# mini_census.sh — one bounded batch of the census, for the mini (Thu 3 Dec 2026).
#
#   ~/git0/flush-util/run_remote --host mini --max-gb 1 --timeout 600 \
#       --cd /Users/solid/drive.unsynced/artifacts/orbifold-weaves/math/dynamics -- bash mini_census.sh <out.jsonl> <census arguments>
#
# The census arguments are those of census.mjs (<sig> <seed> [<cut> <len|tw> | all] [--len N] [--tw N] [--R r] [--Rc r]).
# Several runs in one batch: separate them with a lone "+". Each batch must end within run_remote's 600 s.
set -u
cd "$(dirname "$0")" || exit 1
# (copy in orbifold-weaves-in-depth/research: no default AGF_REPO here: the scripts find the repo they sit in, four folders up; was the mini's)
out="$1"; shift
mkdir -p "$(dirname "$out")"
run=()
flush() {
  if [ "${#run[@]}" -gt 0 ]; then
    node census.mjs "${run[@]}" --out "$out" || echo "FAILED: ${run[*]}" >&2
  fi
  run=()
}
for a in "$@"; do
  if [ "$a" = "+" ]; then flush; else run+=("$a"); fi
done
flush
