#!/bin/bash
# run-triangles.sh — triangle orbifolds (no simple class: the page's loose rule) -> triangles.log
cd "$(dirname "$0")"
: > triangles.log
for s in 237 238 239 245 246 255 266 334 335 344 345 444 23i 24i 33i 2ii 3ii iii; do
  timeout 60 node survey.mjs "$s" 0 > "data/tri-$s.out" 2>&1 || echo "## $s FAILED (exit $?)" >> triangles.log
  grep -h "^## \|^in sight\|^   *[0-9]*  len\|^orbits of crossing\|lines through one point\|alone:\|^{" "data/tri-$s.out" | cut -c1-260 >> triangles.log
  echo >> triangles.log
done
