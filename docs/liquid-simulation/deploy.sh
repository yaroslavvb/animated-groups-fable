#!/bin/bash
# Deploy this folder to https://liquid-simulation.pages.dev
# (Cloudflare Pages project liquid-simulation, account e1e1985643cc8491f400c94ffc9f399a).
# GitHub Pages serves the same folder at https://yaroslavvb.github.io/animated-groups-fable/liquid-simulation/
# on every push to main; this script is only for the Cloudflare copy.
#
# Usage: bash docs/liquid-simulation/deploy.sh
#
# wrangler runs from an empty folder under /tmp. `wrangler pages deploy` puts .wrangler/tmp next to the nearest
# package.json above its working folder; with ~/package.json present that is ~/.wrangler, and once ~/.wrangler
# exists wrangler looks for its login there instead of in ~/Library/Preferences/.wrangler and stops with
# "Not logged in" (wrangler 4.169.1, 29 Nov 2026). $TMPDIR can be under ~, so /tmp is named explicitly.
set -euo pipefail
site="$(cd "$(dirname "$0")" && pwd)"
hash="$(git -C "$site" rev-parse HEAD)"
msg="$(git -C "$site" log -1 --format=%s)"
dirty=false
if [ -n "$(git -C "$site" status --porcelain -- .)" ]; then dirty=true; fi
if [ -x /usr/local/Cellar/node/25.2.1/bin/node ]; then export PATH=/usr/local/Cellar/node/25.2.1/bin:$PATH; fi
export CLOUDFLARE_ACCOUNT_ID=e1e1985643cc8491f400c94ffc9f399a
work="$(mktemp -d /tmp/liquid-simulation-deploy.XXXXXX)"
cd "$work"
npx -y wrangler@latest pages deploy "$site" --project-name liquid-simulation --branch main \
  --commit-hash "$hash" --commit-message "$msg" --commit-dirty="$dirty"
cd /
rm -rf "${work:?}"
if [ -d "$HOME/.wrangler" ]; then echo "warning: ~/.wrangler exists; wrangler will not find its login until it is removed" >&2; fi
