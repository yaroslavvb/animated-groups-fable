#!/bin/bash
# run_fourcone.sh — the four-feature spheres, one short process at a time:  bash run_fourcone.sh > logs/fourcone.log
cd "$(dirname "$0")"
: > data/fourcone.jsonl
for case in "3333 0 3.2" "3333 1 3.2" "3333 2 3.2" "iiii 0 2.4" "iiii 1 2.4" "2345 0 2.6" "2345 1 2.6" "2345 2 2.6" "2233 0 3.6" "2233 1 3.6" "2223 0 4.2" "2223 1 4.2" "4444 1 3.2" "2266 1 3.2"; do
  timeout 170 node fourcone.mjs $case 2>&1 | cut -c1-520
done
