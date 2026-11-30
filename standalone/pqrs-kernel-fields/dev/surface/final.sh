#!/bin/bash
# final.sh — the jump scans again on the final code (weld, steady continuity, camera clamp): one per signature and a
# long Length drag where the camera follows; then the read-back and the cone check once more. One Chrome at a time.
cd /Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields || exit 1
S=/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/surface
OUT=$S/jump-final
LOG=$S/final.log
mkdir -p "$OUT"; : > "$LOG"
P='standalone/pqrs-kernel-fields/dev/surface/index.html'
C='#cards .pq-card[data-key="'
for spec in "3333-tw3|#k=3333|03|12|1|-0.5|0.5|500" "2345-tw2|#k=2345|02|13|1|-0.5|0.5|500" "2222-tw3|#k=2222|03|12|1|-0.5|0.5|500" "4444-tw2|#k=4444|02|13|1|-0.5|0.5|500" "2223-tw1|#k=2223|01|23|1|-0.5|0.5|500" "3333-Llong|#k=3333&tw=0.18|01|23|0|1.6|5.2|450" "2345-Llong|#k=2345&tw=0.31|01|23|0|1.6|4.6|450"; do
  IFS='|' read -r name hash k1 k2 nth from to steps <<< "$spec"
  echo "=== $name $hash $k1|$k2 nth=$nth $from..$to/$steps" >> "$LOG"
  timeout 900 node tools/jumpscan.mjs "$P$hash" --slider "${C}${k1}|${k2}\"] input[type=range] >> nth=$nth" --from "$from" --to "$to" --steps "$steps" --canvas '#view' --press "${C}01|23\"] input[type=range] >> nth=1,${C}02|13\"] input[type=range] >> nth=0" --out "$OUT" --name "$name" 2>&1 | tail -6 >> "$LOG"
done
echo "=== readback" >> "$LOG"; TAG=final timeout 600 node dev/surface/drive.mjs readback >> "$LOG" 2>&1
echo DONE >> "$LOG"
