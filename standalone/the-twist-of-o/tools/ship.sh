#!/bin/bash
# Put the page where it is served: docs/ (GitHub Pages, on the next push to main) and Spacesheep (at once): the page,
# and the film as a page of its own.   usage: tools/ship.sh "<what changed>"   Then commit and push.
# The Spacesheep folders are ~/spacesheep/yaroslavvb/the-twist-of-o and …/the-twist-of-o-film, each pinned to its
# space by its .spacesheep.json; a machine without them only writes docs/.
set -u
D="$(cd "$(dirname "$0")/.." && pwd)"
R="$(cd "$D/../.." && pwd)"
SP="$HOME/spacesheep/yaroslavvb"
[ $# -eq 1 ] || { echo 'usage: ship.sh "<what changed>"'; exit 2; }
cp "$D/index.html" "$R/docs/the-twist-of-o.html" || exit 1
bash "$D/tools/film-page.sh" "$R/docs/the-twist-of-o-film.html" || exit 1
for name in the-twist-of-o the-twist-of-o-film; do
  dir="$SP/$name"
  if [ ! -f "$dir/.spacesheep.json" ]; then echo "$name: no pinned folder at $dir, not deployed"; continue; fi
  cp "$R/docs/$name.html" "$dir/index.html" || exit 1
  (cd "$dir" && spacesheep deploy . -m "$1" 2>&1 | grep -E "✓|✗|rror|hang")
  # who can open it now: a deploy from the command line has changed that before, so it is read back every time
  id=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['space'])" "$dir/.spacesheep.json")
  spacesheep call get_space "uuid=$id" 2>/dev/null | python3 -c "import json,sys;d=json.load(sys.stdin);print('  ', d['url'], '· visibility', d['visibility'], '· open', d['open'], '· listed', d['listed'], '· version', d['versions'][0]['sha'])"
done
