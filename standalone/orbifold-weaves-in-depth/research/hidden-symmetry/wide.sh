#!/bin/bash
# wide.sh — the whole symmetry search at states drawn over a wide range of every Length (1 .. 4.2) and Twist (-0.5 .. 0.5):
# one bounded node process at a time; the tally of each surface is kept as data/wide-<sig>.txt, its states as data/wide-<sig>.jsonl.
#   bash wide.sh a     the five surfaces of the task and 3344
#   bash wide.sh b     the controls
# (copy in orbifold-weaves-in-depth/research: the states go to $HS_JSON_DIR, default data/json, not kept here;
#  then: python3 -I wide-tally.py > data/wide-tally.txt)
cd "$(dirname "$0")" || exit 1
part="${1:-a}"
J="${HS_JSON_DIR:-data/json}"; mkdir -p "$J"; export HS_JSON_DIR="$J"
w() { local name; name="$(echo "$1" | tr '*' 'x')"; timeout 100 node wide.mjs "$@" --budget=50 > "data/wide-$name.txt" 2>&1; echo "wide $1: exit $?"; }
if [ "$part" = a ]; then
  w 3333 40 101; w 2233 40 101; w 3344 40 101; w o3 40 101; w o33 40 101
  # oo: with Lengths 1 .. 4.2 every covering radius is above the cap, so its Lengths are drawn in 1.3 .. 2.9 and the cap
  # is 3.0 (still above the cap at every state: the row of the report says so); the first --budget given is the one used
  w oo 30 101 --lo=1.3 --hi=2.9 --rsmax=3.0 --budget=80
fi
if [ "$part" = b ]; then
  w 2345 30 101; w 22222 30 101; w 2223 30 101; w o2222 20 101
fi
