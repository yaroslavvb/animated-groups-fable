#!/bin/bash
# Run one of this folder's headless checks on the mini against a build that lies on this machine (AGENTS.md: the
# 120 Hz check runs on the mini, not on the Intel). The build and the tool go over ssh; the mini needs Chrome and the
# Codex runtime's Node, nothing of this repo.
# usage: tools/jitter-on-mini.sh <label> [site-dir [tool.mjs [args ...]]]
#   site-dir  a folder with index.html, simple.html and fenchel-nielsen-coi-sw.js (default: this page's site/)
#   tool      a file of tools/ (default: jitter-120hz-check.mjs; jitter-profile.mjs says what ran in each long gap)
#   FN_MINI   the ssh name of the machine (default: mini)
set -u
here=$(cd "$(dirname "$0")" && pwd)
label=${1:?label}
site=${2:-$here/../site}
tool=${3:-jitter-120hz-check.mjs}
shift
if [ $# -gt 0 ]; then shift; fi
if [ $# -gt 0 ]; then shift; fi
host=${FN_MINI:-mini}
d="tmp/fn-jitter/$label-$(date +%s)"
ssh -o BatchMode=yes "$host" "mkdir -p ~/$d/site ~/$d/tools" || exit 1
tar -C "$site" -cf - . | ssh -o BatchMode=yes "$host" "tar -C ~/$d/site -xf -" || exit 1
ssh -o BatchMode=yes "$host" "cat > ~/$d/tools/$tool" < "$here/$tool" || exit 1
ssh -o BatchMode=yes "$host" "cd ~/$d && N=\$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node; [ -x \"\$N\" ] || N=/opt/homebrew/bin/node; \"\$N\" tools/$tool $* 2>&1"
echo "exit $? ($label: $tool on $host, in ~/$d)"
