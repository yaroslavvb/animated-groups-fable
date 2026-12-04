#!/bin/bash
# Copy standalone/the-charts-of-o/index.html to docs/the-charts-of-o.html.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"
R="$(cd "$D/../.." && pwd)"
cp "$D/index.html" "$R/docs/the-charts-of-o.html"
echo "Copied $D/index.html -> $R/docs/the-charts-of-o.html"
