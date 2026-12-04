#!/bin/bash
# run_tiers.sh — tiers_check.mjs on the surfaces of the census (each call a few seconds).   bash run_tiers.sh > data/tiers_check.txt
set -u
cd "$(dirname "$0")" || exit 1
for sig in 2345 3333 2223 22222 o33 oo '23**' 234567; do
  for seed in 0 1 2; do timeout 100 node tiers_check.mjs "$sig" "$seed" || echo "FAILED $sig $seed"; done
done
