#!/bin/bash
# run-circles.sh — circles round the cone points and horocycles round the cusps -> circles.log
cd "$(dirname "$0")"
: > circles.log
run() { timeout 100 node circles.mjs "$@" >> circles.log 2>&1 || echo "## $* FAILED (exit $?)" >> circles.log; echo >> circles.log; }
run iii
run 3333
run 3333 1
run 2345
run 2345 1
run 2223
run 22222
run 237 0 0.6
run 2233 1
run o33 1
run iiii
run iiii 1
run 23i 0 0.8
