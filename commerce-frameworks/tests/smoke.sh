#!/usr/bin/env bash
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
export ASTRO_TELEMETRY_DISABLED=1 NUXT_TELEMETRY_DISABLED=1 CI=1
cp "$ROOT/tests/package.json" "$ROOT/tests/package-lock.json" .
npm ci --ignore-scripts --no-audit --no-fund
cp "$ROOT/tests/frameworks.test.mjs" .
cp -R "$ROOT/tests/fixtures" .
for p in medusa payload astro nuxt; do
  target="fixtures/$p"
  if [[ "$p" = astro || "$p" = nuxt ]]; then target="$target/plugin"; fi
  mkdir -p "$target"
  cp "$ROOT/packages/$p/"* "$target"
done
node --test frameworks.test.mjs
(cd fixtures/astro && "$TMP/node_modules/.bin/astro" build)
grep -q 'w=640&amp;h=400&amp;fit=cover&amp;fmt=webp&amp;q=80' fixtures/astro/dist/index.html
(cd fixtures/nuxt && "$TMP/node_modules/.bin/nuxt" generate)
grep -q 'w=640&amp;h=400&amp;fit=cover&amp;fmt=webp&amp;q=80' fixtures/nuxt/.output/public/index.html
echo 'All framework smoke checks passed'
