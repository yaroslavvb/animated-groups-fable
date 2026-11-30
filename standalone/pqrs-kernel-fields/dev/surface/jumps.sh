#!/bin/bash
# jumps.sh — the Surface pane's jump scans (tools/jumpscan.mjs on dev/surface/index.html), one after another.
# Output: S/build/surface/jump/<name>.tsv/.json and jumps.log
cd /Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields || exit 1
OUT=/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/surface/jump
P='standalone/pqrs-kernel-fields/dev/surface/index.html'
C='#cards .pq-card[data-key="'
run() { # name hash card(key) which(nth) from to steps press...
  local name=$1 hash=$2 key=$3 nth=$4 from=$5 to=$6 steps=$7; shift 7
  echo "=== $name $hash $key nth=$nth $from..$to/$steps" >> "$OUT/jumps.log"
  timeout 900 node tools/jumpscan.mjs "$P$hash" --slider "$C$key\"] input[type=range] >> nth=$nth" --from "$from" --to "$to" --steps "$steps" --canvas '#view' --press "$*" --out "$OUT" --name "$name" 2>&1 | tail -8 >> "$OUT/jumps.log"
}
mkdir -p "$OUT"
: > "$OUT/jumps.log"
for spec in "$@"; do
  case "$spec" in
    3333-tw1) run 3333-tw1 '#k=3333' '01|23' 1 -0.5 0.5 500 "${C}02|13\"] input[type=range] >> nth=1,${C}03|12\"] input[type=range] >> nth=1,${C}02|13\"] input[type=range] >> nth=0" ;;
    3333-tw2) run 3333-tw2 '#k=3333' '02|13' 1 -0.5 0.5 500 "${C}01|23\"] input[type=range] >> nth=1,${C}03|12\"] input[type=range] >> nth=0" ;;
    3333-tw3) run 3333-tw3 '#k=3333' '03|12' 1 -0.5 0.5 500 "${C}01|23\"] input[type=range] >> nth=0,${C}02|13\"] input[type=range] >> nth=1" ;;
    2345-tw1) run 2345-tw1 '#k=2345' '01|23' 1 -0.5 0.5 500 "${C}02|13\"] input[type=range] >> nth=1" ;;
    2345-tw2) run 2345-tw2 '#k=2345' '02|13' 1 -0.5 0.5 500 "${C}03|12\"] input[type=range] >> nth=1" ;;
    2345-tw3) run 2345-tw3 '#k=2345' '03|12' 1 -0.5 0.5 500 "${C}01|23\"] input[type=range] >> nth=1" ;;
    2222-tw1) run 2222-tw1 '#k=2222' '01|23' 1 -0.5 0.5 500 "${C}02|13\"] input[type=range] >> nth=1" ;;
    2223-tw1) run 2223-tw1 '#k=2223' '01|23' 1 -0.5 0.5 500 "${C}02|13\"] input[type=range] >> nth=1" ;;
    4444-tw1) run 4444-tw1 '#k=4444' '01|23' 1 -0.5 0.5 500 "${C}03|12\"] input[type=range] >> nth=1" ;;
    2223-tw3) run 2223-tw3 '#k=2223' '03|12' 1 -0.5 0.5 500 "${C}01|23\"] input[type=range] >> nth=1" ;;
    2222-tw2) run 2222-tw2 '#k=2222' '02|13' 1 -0.5 0.5 500 "${C}01|23\"] input[type=range] >> nth=0" ;;
    4444-tw2) run 4444-tw2 '#k=4444' '02|13' 1 -0.5 0.5 500 "${C}01|23\"] input[type=range] >> nth=1" ;;
    3333-L1) run 3333-L1 '#k=3333&tw=0.18' '01|23' 0 3.5 4.4 450 "${C}02|13\"] input[type=range] >> nth=1" ;;
    3333-L1fine) run 3333-L1fine '#k=3333&tw=0.18' '01|23' 0 3.85 4.05 200 "${C}03|12\"] input[type=range] >> nth=1" ;;
    3333-tw1fine) run 3333-tw1fine '#k=3333' '01|23' 1 -0.05 0.05 100 "${C}02|13\"] input[type=range] >> nth=1" ;;
  esac
done
echo DONE >> "$OUT/jumps.log"
