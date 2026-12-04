#!/bin/bash
# run_share.sh — share.mjs on the surfaces of the census (each call a second or two).   bash run_share.sh > data/share.txt
set -u
cd "$(dirname "$0")" || exit 1
for sig in 2345 3333 2223 22222 o33 oo '23**' 234567; do
  for seed in 0 1 2; do timeout 60 node share.mjs "$sig" "$seed" || echo "FAILED $sig $seed"; done
done
