#!/bin/bash
# run-sweeps.sh — the slider sweeps, one surface after another (each a single node process of a few seconds)
cd "$(dirname "$0")"
for s in "$@"; do timeout 100 node sweep.mjs "$s" 120; done
