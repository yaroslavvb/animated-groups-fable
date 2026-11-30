#!/bin/bash
# after2.sh — the checks again after the puff weld (pane.js weld) and the film fix (harness.js frame 0):
# Play filmed, the seam pictures, and four jump scans as a regression check. One Chrome at a time.
cd /Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields || exit 1
S=/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/surface
LOG=$S/after2.log
: > "$LOG"
echo "=== film" >> "$LOG"; TAG=weld timeout 900 node dev/surface/drive.mjs film '#k=3333&tw=0.3' '#k=2345&tw=0.3' '#k=2222&tw=0.3' '#k=2223&tw=0.3&card=2' '#k=3333&tw=0.3&card=2' >> "$LOG" 2>&1
echo "=== seamshots" >> "$LOG"; TAG=weld timeout 600 node dev/surface/drive.mjs seamshots >> "$LOG" 2>&1
mkdir -p "$S/jump-weld"
P='standalone/pqrs-kernel-fields/dev/surface/index.html'
C='#cards .pq-card[data-key="'
for spec in "3333-tw1|#k=3333|01|23|1|-0.5|0.5|500" "3333-tw3|#k=3333|03|12|1|-0.5|0.5|500" "2222-tw1|#k=2222|01|23|1|-0.5|0.5|500" "3333-L1|#k=3333&tw=0.18|01|23|0|3.5|4.4|450"; do
  IFS='|' read -r name hash k1 k2 nth from to steps <<< "$spec"
  echo "=== jump $name" >> "$LOG"
  timeout 900 node tools/jumpscan.mjs "$P$hash" --slider "${C}${k1}|${k2}\"] input[type=range] >> nth=$nth" --from "$from" --to "$to" --steps "$steps" --canvas '#view' --press "${C}02|13\"] input[type=range] >> nth=1" --out "$S/jump-weld" --name "$name" 2>&1 | tail -6 >> "$LOG"
done
echo DONE >> "$LOG"
