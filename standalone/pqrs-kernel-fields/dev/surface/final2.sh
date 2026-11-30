#!/bin/bash
# final2.sh — after the squash moved to the plane through the solid's middle: the hardest drags again and Play films.
cd /Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields || exit 1
S=/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/surface
OUT=$S/jump-final2
LOG=$S/final2.log
mkdir -p "$OUT"; : > "$LOG"
P='standalone/pqrs-kernel-fields/dev/surface/index.html'
C='#cards .pq-card[data-key="'
for spec in "3333-tw3|#k=3333|03|12|1|-0.5|0.5|500" "4444-tw2|#k=4444|02|13|1|-0.5|0.5|500" "3333-tw1|#k=3333|01|23|1|-0.5|0.5|500" "2345-tw2|#k=2345|02|13|1|-0.5|0.5|500" "3333-L1fine|#k=3333&tw=0.18|01|23|0|3.85|4.05|200"; do
  IFS='|' read -r name hash k1 k2 nth from to steps <<< "$spec"
  echo "=== $name $hash $k1|$k2 nth=$nth $from..$to/$steps" >> "$LOG"
  timeout 900 node tools/jumpscan.mjs "$P$hash" --slider "${C}${k1}|${k2}\"] input[type=range] >> nth=$nth" --from "$from" --to "$to" --steps "$steps" --canvas '#view' --press "${C}02|13\"] input[type=range] >> nth=1,${C}03|12\"] input[type=range] >> nth=0" --out "$OUT" --name "$name" 2>&1 | tail -6 >> "$LOG"
done
echo "=== film" >> "$LOG"; DETAIL=1 TAG=origin timeout 900 node dev/surface/drive.mjs film '#k=3333&tw=0.3' '#k=3333&tw=0.3&card=2' '#k=4444&tw=0.3&card=1' '#k=2222&tw=0.3&card=2' '#k=2345&tw=0.3&card=1' >> "$LOG" 2>&1
echo DONE >> "$LOG"
