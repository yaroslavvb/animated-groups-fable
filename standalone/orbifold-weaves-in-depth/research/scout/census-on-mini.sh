#!/bin/bash
# Run on the mini (through run_remote): the census of the cyclic colour rule over every four-point sphere.
# (copy in orbifold-weaves-in-depth/research: the repo is found by rps-census.mjs, four folders up; was the mini's fixed paths)
cd "$(dirname "$0")" || exit 1
NODE=$(command -v node || echo /opt/homebrew/bin/node)
"$NODE" --version
"$NODE" rps-census.mjs all 8 60 50
