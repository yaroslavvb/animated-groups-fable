#!/bin/bash
# mini_ranks.sh — ranks.mjs for every surface of the census, or event_ranks.mjs, on the mini (bounded by run_remote):
#   run_remote --host mini --max-gb 1 --timeout 600 --cd <this folder> -- bash mini_ranks.sh ranks > data/ranks.jsonl
#   run_remote --host mini --max-gb 1 --timeout 600 --cd <this folder> -- bash mini_ranks.sh events > data/event_ranks.txt
# (event_ranks.mjs reads the census's files in data/: copy them to the mini first.)
set -u
cd "$(dirname "$0")" || exit 1
# (copy in orbifold-weaves-in-depth/research: no default AGF_REPO here: the scripts find the repo they sit in, four folders up; was the mini's)
if [ "${1:-ranks}" = "events" ]; then
  shift
  node event_ranks.mjs "$@"          # (with a name: that file of data/, e.g. twist_longer -> data/event_ranks_longer.txt)
else
  for sig in 2345 3333 2223 22222 o33 oo '23**' 234567; do
    for seed in 0 1 2; do node ranks.mjs "$sig" "$seed" all --steps 400 || echo "{\"sig\":\"$sig\",\"seed\":$seed,\"failed\":\"exit\"}"; done
  done
fi
