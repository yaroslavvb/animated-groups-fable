#!/bin/bash
# mini_small.sh — small.mjs over the surfaces of the census, on the mini:
#   run_remote --host mini --max-gb 1 --timeout 600 --cd <this folder> -- bash mini_small.sh > data/small.txt
set -u
cd "$(dirname "$0")" || exit 1
# (copy in orbifold-weaves-in-depth/research: no default AGF_REPO here: the scripts find the repo they sit in, four folders up; was the mini's)
for seed in 0 1 2 3 4 5; do node small.mjs 2345 "$seed" all --steps 800 || echo "FAILED 2345 $seed"; done
for sig in 3349 3999 2379 3457 3355 3333 2223; do
  for seed in 0 1 2; do node small.mjs "$sig" "$seed" all --steps 800 || echo "FAILED $sig $seed"; done
done
for sig in 22222 o33 oo '23**' 234567; do
  for seed in 0 1 2; do node small.mjs "$sig" "$seed" all --steps 200 || echo "FAILED $sig $seed"; done
done
