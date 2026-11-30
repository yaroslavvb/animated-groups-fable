#!/bin/bash
# then-after.sh — wait for the jump-scan batch (jumps.sh) to write DONE, then run after.sh (one Chrome at a time).
until grep -q DONE /Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/surface/jump/jumps.log; do sleep 15; done
bash /Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/dev/surface/after.sh
