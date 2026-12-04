#!/bin/bash
# run-twoply-eps.sh — the alternating interlacing of two-ply placements and the group's action on it -> twoply-eps.log
cd "$(dirname "$0")"
: > twoply-eps.log
run() { timeout 100 node twoply-eps.mjs "$@" >> twoply-eps.log 2>&1 || echo "## $* FAILED (exit $?)" >> twoply-eps.log; echo >> twoply-eps.log; }
run 2223 0,1 0 1
run 2223 0,1 0.05 1
run 2223 all 0.05 1
run 2223 all 0.05
run 2233 0,1 0 1
run 2233 0,1 0.05 1
run 2233 all 0.05 1
run 22222 5,10 0
run 22222 5,10 0.05
run 22222 0,1,2,3,4 0.05
# (o2222 all 0.05 1 was tried and did not end within 100 s on this Mac: too many lines; not run)
