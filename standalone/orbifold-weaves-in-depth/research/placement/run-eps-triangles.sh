#!/bin/bash
# run-eps-triangles.sh — the alternating interlacing's eps for the loose families of the triangle orbifolds whose
# lines are in general position (triangles.log), one process after another -> eps-triangles.log
cd "$(dirname "$0")"
: > eps-triangles.log
run() { timeout 100 node eps.mjs "$@" >> eps-triangles.log 2>&1 || echo "## $* FAILED (exit $?)" >> eps-triangles.log; echo >> eps-triangles.log; }
run 237 all
run 239 all
run 239 0
run 245 all
run 334 all
run 345 all
run 24i all
run 33i all
run 23i 0
