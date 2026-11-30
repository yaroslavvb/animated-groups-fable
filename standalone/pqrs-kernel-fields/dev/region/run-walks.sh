#!/bin/bash
# run-walks.sh <first chunk> <last chunk> <chunks> [moves]: the long walks on the mini, one remote call per chunk, in turn.
T=/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/tools
D=/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/dev/region
for c in $(seq "$1" "$2"); do
  REMOTE_QUIET=1 bash "$T/remote-node.sh" "$D/walks.mjs" "$c" "$3" "${4:-2000}"
done
