#!/bin/bash
# The film as a page of its own: the page itself, saved with data-film on its html (so it plays the film at its plain
# address, no #film=1 needed) and with a title that says so.   usage: film-page.sh <out.html>
set -u
D="$(cd "$(dirname "$0")/.." && pwd)"
[ $# -eq 1 ] || { echo "usage: film-page.sh <out.html>"; exit 2; }
sed -e 's|<html lang="en">|<html lang="en" data-film="1">|' -e 's|<title>The twist of o</title>|<title>The twist of o, the film</title>|' "$D/index.html" > "$1" || exit 1
grep -q '<html lang="en" data-film="1">' "$1" && grep -q '<title>The twist of o, the film</title>' "$1" || { echo "the film page was not made: index.html's first lines have changed"; exit 1; }
