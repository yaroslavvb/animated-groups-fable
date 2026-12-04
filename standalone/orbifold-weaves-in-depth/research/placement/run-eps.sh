#!/bin/bash
# run-eps.sh — the alternating interlacing's eps for the placements of the report, one process after another -> eps.log
cd "$(dirname "$0")"
: > eps.log
run() { timeout 100 node eps.mjs "$@" >> eps.log 2>&1 || echo "## $* FAILED (exit $?)" >> eps.log; echo >> eps.log; }
run 237 all
run 23i 0
run 'k=3333&p=01a.a23&c=2.85668_0.25_0' short3
run 3333 short2
run 3333 short3 1
run 2345 all
run 2345 all 1
run 2223 all 1
run 2223 0,1 1
run 2233 0,1 1
run 2233 1,2 1
run 22222 5,10
run 234567 short3 1
run 234567 0,3,4 1
run o3 0,1 1
run o3 0,1,2 1
run o33 0,1 1
run oo all 1
run '33*' 0,1
run '33*' 1
run '333*' all 1
run '23**' all 1
run '22*22' 0,3
run 'o*' 0,1 1
run iiii short3 1
