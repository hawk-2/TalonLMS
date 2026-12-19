#!/usr/bin/env bash
# Build the web app and deploy it to Vercel.
# Usage: tools/deploy-web.sh [--build-only]
set -euo pipefail
cd "$(dirname "$0")/.."

# The site calls the gateway through its own address (web/vercel.json), so the gateway
# doesn't need the site on its origin allowlist.
VITE_TALON_GATEWAY='' bun run build
cp web/vercel.json web/dist/vercel.json
[[ "${1:-}" == --build-only ]] && exit 0

site=$(mktemp -d)
trap 'rm -rf "$site"' EXIT
cp -R web/dist/. "$site/"
cd "$site"
scope=${TALON_VERCEL_SCOPE:-2high}
npx --yes vercel@latest link --yes --project "${TALON_VERCEL_PROJECT:-talon-mock}" --scope "$scope"
rm -f .env.local
npx --yes vercel@latest deploy --prod --yes --scope "$scope"
