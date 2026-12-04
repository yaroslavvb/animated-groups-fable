#!/bin/bash
# run-eps-extra.sh — the four runs of eps.mjs in eps-extra.log, one process after another -> eps-extra.log
# (new in orbifold-weaves-in-depth/research: the staging folder kept eps-extra.log but not how it was made; these
# commands are read off its four headers, and they give it again byte for byte)
cd "$(dirname "$0")"
: > eps-extra.log
run() { timeout 100 node eps.mjs "$@" >> eps-extra.log 2>&1 || echo "## $* FAILED (exit $?)" >> eps-extra.log; }
run 22222 0,1,2,3,4
run 2223 0,1,2 1
run o3 0,1,2
run 3333 0,1,2
