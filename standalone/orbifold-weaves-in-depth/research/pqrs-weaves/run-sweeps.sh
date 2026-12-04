#!/bin/bash
# run-sweeps.sh — the sweeps of sweep.mjs, one surface after another (run on the mini through run_remote).
for s in 2222 3333 2233 2345 2223 4444; do
  SIG=$s NTW=120 NEXT=200 NL=48 node sweep.mjs > sweep-$s.out.txt 2>&1
  echo "$s exit $?"
done
