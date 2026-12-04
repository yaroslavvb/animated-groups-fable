#!/bin/bash
# run_fulltwist.sh — a full Twist of every cut of each surface, one short process at a time:  bash run_fulltwist.sh > logs/fulltwist.log
cd "$(dirname "$0")"
: > data/fulltwist.jsonl
for case in "3333 1 24 3.0 5.5" "3333 2 24 3.0 5.5" "2345 1 24 3.0 5.5" "2233 1 24 3.0 5.5" "iiii 1 24 2.6 4.5" "22222 1 16 2.6 4.4" "o3 1 24 2.6 4.6" "o33 1 24 2.6 4.6" "o2222 1 16 2.4 4.2" "oo 1 16 2.4 4.2" "of 1 24 2.6 4.6"; do
  s=$(date +%s)
  timeout 100 node fulltwist.mjs $case 2>&1 | cut -c1-900
  echo "   [$case: $(( $(date +%s) - s )) s, exit ${PIPESTATUS[0]}]"
done
