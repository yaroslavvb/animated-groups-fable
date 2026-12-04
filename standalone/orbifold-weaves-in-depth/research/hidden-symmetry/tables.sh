#!/bin/bash
# tables.sh — every table of symmetry results in data/, made again from scratch (one bounded node process at a time).
#   bash tables.sh a      the five surfaces of the task at seeds 1, 2, 3
#   bash tables.sh b      controls, mirrors, crowns, cusps, funnels
#   bash tables.sh c      the page's default (symmetric) states, the slope studies, flat 2222
#   bash tables.sh d      twenty more states of oo; mirror signatures from the published table of pairs
# Each part ends within a few minutes; the text of every run is kept as data/table-*.txt, data/slopes-*.txt, data/flat-*.txt.
# (copy in orbifold-weaves-in-depth/research: the JSON of every run goes to $HS_JSON_DIR, default data/json, about
#  0.4 MB, which is not kept here; node digest.mjs condenses it into data/runs.json. Otherwise as in the research folder.)
cd "$(dirname "$0")" || exit 1
part="${1:-a}"
J="${HS_JSON_DIR:-data/json}"; mkdir -p "$J"; export HS_JSON_DIR="$J"
b() { local out="$1"; shift; timeout 115 node batch.mjs "$@" --budget=95 > "data/$out" 2>&1; echo "$out: exit $?"; }
s() { timeout 110 node slopes.mjs "$1" "$2" "$3" "--json=$J/slopes-$1-$2-L$3.json" > "data/slopes-$1-$2-L$3.txt" 2>&1; echo "slopes $1 $2 $3: exit $?"; }
if [ "$part" = a ]; then
  b table-main-a.txt 3333,2233 1,2,3 --rtest=3.2
  b table-main-b.txt o33,o3 1,2,3 --rtest=3.2
  b table-main-c.txt oo 1,2,3 --rtest=3.2
fi
if [ "$part" = b ]; then
  b table-controls-a.txt 2345,22222,2223,3344 1,2
  b table-controls-b.txt 234567 1 --rsmax=3.5
  b table-controls-c.txt o2222 1 --rsmax=3.6
  b table-mirrors-a.txt '33*,o*,333*,23**,22*22' 1
  b table-mirrors-b.txt '33*23' 1 --cut=4 --wide --tag=cut4
  b table-mirrors-c.txt '33*23' 1
  b table-open-a.txt 237,23i,iiii,of,22f 1
  b table-open-b.txt fff 1 --loose --cut=3 --wide --tag=loose3
  b table-open-c.txt 237,23i 1 --loose --tag=loose
  b table-open-d.txt 33ii,oi,oii,3iii,33ff,ffff 1
  b table-open-e.txt 33ff,ffff 1 --cut=3.5 --wide --tag=cut3.5
  timeout 100 node run.mjs 'k=33ff&p=01c.cab&c=2.1_0_1_m0/2.1_0_2_m1/4.08737_-0.29295_3' 1 --cut=3.5 --wide "--json=$J/sym-33ff-equal-cuffs.json" > data/table-open-f.txt 2>&1; echo "table-open-f.txt: exit $?"
fi
if [ "$part" = d ]; then
  # twenty more states of oo near the page's default (the cap on the covering radius raised to 3.0), and a few
  # mirror signatures from the published table of pairs (the page does not read a crown with fewer than three features)
  b table-more-oo.txt oo 4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23 --rtest=3.2 --rsmax=3.0 --tag=more
  b table-nec-a.txt '3*22,4*22,*22*,34*,44*,2*22' 1 --tag=nec
fi
if [ "$part" = c ]; then
  b table-default.txt 2223,3333,2233,o3,22222 1 --default --tag=default
  s 3333 1 9.6; s 3333 2 9.6; s 3333 3 9.6; s iiii 1 9.0; s o3 1 7.5; s o33 1 7.6; s oo 1 5.6; s 2233 1 7; s 3344 1 8.6
  timeout 60 node flat.mjs 2.3 0.17 1.9 "--json=$J/flat-2.3-0.17.json" > data/flat-2.3-0.17.txt 2>&1; echo "flat: exit $?"
  timeout 60 node flat.mjs 2.3 0.17 1.5 "--json=$J/flat-2.3-0.17-cut1.5.json" > data/flat-2.3-0.17-cut1.5.txt 2>&1; echo "flat: exit $?"
  timeout 60 node flat.mjs 3.1 -0.31 2.6 "--json=$J/flat-3.1--0.31-cut2.6.json" > data/flat-3.1--0.31-cut2.6.txt 2>&1; echo "flat: exit $?"
  timeout 60 node flat.mjs 2 0 1.9 "--json=$J/flat-2-0.json" > data/flat-2-0.txt 2>&1; echo "flat: exit $?"
fi
