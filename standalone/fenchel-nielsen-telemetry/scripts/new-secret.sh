#!/bin/bash
# Makes one of the collector's two secrets, keeps it in this Mac's login Keychain, and gives Cloudflare its SHA-256.
#   bash scripts/new-secret.sh write-key    the key that deleting records and renaming a device take
#   bash scripts/new-secret.sh password     the dashboard's password
#   ... --dry-run                           makes one, checks every step that stays on this Mac, and keeps nothing
# The secret is printed nowhere. To read it: Keychain Access, the login keychain, the item this script names; or
#   security find-generic-password -s orbiflow-telemetry-write-key -w
# A new one takes the place of the old one at once: each browser asks for it the next time it is needed.
set -euo pipefail
cd "$(dirname "$0")/.."
kind="${1:-}"; dry="${2:-}"
case "$kind" in
  write-key) name=WRITE_KEY_SHA256; item=orbiflow-telemetry-write-key ;;
  password) name=DASHBOARD_PASS_SHA256; item=orbiflow-telemetry ;;
  *) echo "usage: bash scripts/new-secret.sh write-key|password [--dry-run]" >&2; exit 2 ;;
esac
if [ -n "$dry" ] && [ "$dry" != "--dry-run" ]; then echo "unknown option: $dry" >&2; exit 2; fi
[ -n "$dry" ] && item="$item-dry-run"
hash_of() { shasum -a 256 | cut -d ' ' -f 1; }

secret="$(openssl rand -base64 24 | tr '+/' '-_' | tr -d '=\n')"
hash="$(printf %s "$secret" | hash_of)"
# (by way of security's own input, so that the secret never stands in a command line)
printf 'add-generic-password -U -a orbiflow -s %s -w %s\n' "$item" "$secret" | security -i
kept="$(security find-generic-password -s "$item" -w | tr -d '\n' | hash_of)"
unset secret
if [ "$kept" != "$hash" ]; then echo "the Keychain did not keep it: nothing was changed at Cloudflare" >&2; exit 1; fi

if [ -n "$dry" ]; then
  security delete-generic-password -s "$item" >/dev/null
  echo "dry run: made, kept, read back and removed again; nothing was sent to Cloudflare"
  exit 0
fi
printf %s "$hash" | npx wrangler secret put "$name"
echo "set. The $kind is in the login Keychain of $(hostname -s), as \"$item\""
