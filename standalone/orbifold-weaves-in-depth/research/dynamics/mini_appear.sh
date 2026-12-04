#!/bin/bash
# mini_appear.sh — appear.mjs on a few sweeps, on the mini:
#   run_remote --host mini --max-gb 1 --timeout 600 --cd <this folder> -- bash mini_appear.sh > data/appear.txt
set -u
cd "$(dirname "$0")" || exit 1
# (copy in orbifold-weaves-in-depth/research: no default AGF_REPO here: the scripts find the repo they sit in, four folders up; was the mini's)
node appear.mjs 2345 0 1 len --steps 800 --show 1
node appear.mjs 2345 1 1 len --steps 800
node appear.mjs 2345 1 1 tw --steps 800
node appear.mjs 3333 1 1 len --steps 800
node appear.mjs 234567 0 2 tw --steps 800
node appear.mjs 234567 1 1 len --steps 800
node appear.mjs 234567 2 3 tw --steps 800
