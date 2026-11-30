#!/bin/bash
# after.sh — the browser checks that follow the jump scans, one after another (one Chrome at a time):
# the two panes at the cone points, Play filmed, frame times (mini, then this Mac's GPU), seam pictures, looks.
cd /Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields || exit 1
S=/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/surface
LOG=$S/after.log
: > "$LOG"
echo "=== cone" >> "$LOG"; timeout 600 node dev/surface/drive.mjs cone >> "$LOG" 2>&1
echo "=== film" >> "$LOG"; timeout 900 node dev/surface/drive.mjs film '#k=3333&tw=0.3' '#k=2345&tw=0.3' '#k=2222&tw=0.3' '#k=2223&tw=0.3&card=2' >> "$LOG" 2>&1
echo "=== time mini" >> "$LOG"; TAG=mini timeout 600 node dev/surface/drive.mjs time '#k=3333&tw=0.17&w=562&h=444' '#k=2345&tw=0.31&L=2.6&w=562&h=444' '#k=2223&w=562&h=444' '#k=2222&tw=0.21&w=562&h=444' '#k=4444&L=2.4&tw=0.4&w=562&h=444' >> "$LOG" 2>&1
echo "=== time intel" >> "$LOG"; TAG=intel PQRS_BROWSER=local timeout 600 node dev/surface/drive.mjs time '#k=3333&tw=0.17&w=562&h=444&n=12' '#k=2345&tw=0.31&L=2.6&w=562&h=444&n=12' '#k=2223&w=562&h=444&n=12' '#k=2222&tw=0.21&w=562&h=444&n=12' >> "$LOG" 2>&1
echo "=== seamshots" >> "$LOG"; timeout 600 node dev/surface/drive.mjs seamshots >> "$LOG" 2>&1
echo "=== looks" >> "$LOG"
for L in pinwheels beads wells glass; do
  case $L in
    pinwheels) J='{"style":"print","palette":"mint","alpha":2.1,"omega":0.5,"beta":1,"mu":1}' ;;
    beads) J='{"style":"print","palette":"mint","alpha":3.2,"omega":0.3,"beta":1,"mu":0.9}' ;;
    wells) J='{"style":"contours","palette":"emerald","alpha":1.8,"omega":1.2,"beta":1,"mu":0.6}' ;;
    glass) J='{"style":"glass","palette":"emerald","alpha":2.1,"omega":0.5,"beta":1,"mu":1}' ;;
  esac
  E=$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$J")
  timeout 300 node dev/surface/drive.mjs shots "look-$L-3333" "#k=3333&tw=0.17&look=$E" >> "$LOG" 2>&1
  timeout 300 node dev/surface/drive.mjs shots "look-$L-2345" "#k=2345&tw=0.31&L=2.6&look=$E" >> "$LOG" 2>&1
done
echo "=== eased vs exact" >> "$LOG"
for T in 0 0.004 0.02 0.08; do
  timeout 300 node dev/surface/drive.mjs shots "flat-3333-tw$T-eased" "#k=3333&tw=$T&az=20&el=10" >> "$LOG" 2>&1
  timeout 300 node dev/surface/drive.mjs shots "flat-3333-tw$T-exact" "#k=3333&tw=$T&az=20&el=10&ease=0" >> "$LOG" 2>&1
done
echo "=== the real page (the shell's dev/shell/index-real.html, read only): the Surface canvas under a Twist drag" >> "$LOG"
C='#cards .pq-card[data-key="'
timeout 900 node tools/jumpscan.mjs 'standalone/pqrs-kernel-fields/dev/shell/index-real.html#k=3333' --slider "${C}01|23\"] input[type=range] >> nth=1" --from -0.5 --to 0.5 --steps 500 --canvas '#view' --press "${C}02|13\"] input[type=range] >> nth=1,${C}03|12\"] input[type=range] >> nth=0" --out "$S/jump-real" --name real-3333-tw1 2>&1 | tail -8 >> "$LOG"
echo DONE >> "$LOG"
