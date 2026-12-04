#!/bin/bash
# run_fulltwist_mirrors.sh — full Twists on the surfaces with mirrors (and one with a funnel beside a cone point):
# does a band keep its colour and its finer type (the side every mirror is on)?
#   bash run_fulltwist_mirrors.sh > logs/fulltwist_mirrors.log        (-> data/fulltwist_mirrors.jsonl)
cd "$(dirname "$0")"
rm -f data/fulltwist_mirrors.jsonl
run() { local t0=$SECONDS; timeout 110 node fulltwist_mirrors.mjs "$@"; echo "   [$*: $((SECONDS - t0)) s, exit $?]"; }
run "o*" 1 24 2.6 4.6
run "o*" 2 24 2.6 4.6
run "333*" 1 24 2.6 4.6
run "333*" 2 24 2.6 4.6
run "23**" 1 24 2.6 4.6
run "23**" 2 24 2.6 4.6
run "22*22" 1 24 2.6 4.6
run "33*23" 1 24 2.6 4.6
run "33*" 1 24 2.6 4.6
