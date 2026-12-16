#!/usr/bin/env bash
# Publishes an over-the-air update to the production channel with the settings
# from mobile/.env.local, then checks that the bundle carries them.
# Usage, from anywhere in the repo:
#   mobile/scripts/publish-update.sh "v0.1.0: what changed"
#   mobile/scripts/publish-update.sh --check-only     # bundle and check, publish nothing
set -euo pipefail

cd "$(dirname "$0")/.."

check_only=false
if [[ ${1:-} == --check-only ]]; then
    check_only=true
    shift
fi
message=${1:-}
if ! $check_only && [[ -z $message ]]; then
    echo 'usage: mobile/scripts/publish-update.sh "vX.Y.Z: what changed"' >&2
    exit 1
fi

if [[ ! -f .env.local ]]; then
    echo "error: mobile/.env.local is missing; it holds the service address and team code" >&2
    exit 1
fi
# eas update --environment stops Expo from reading .env.local, so load it here.
set -a
. ./.env.local
set +a
: "${EXPO_PUBLIC_TALON_GATEWAY:?missing from mobile/.env.local}"
: "${EXPO_PUBLIC_TALON_TEAM_CODE:?missing from mobile/.env.local}"

runtime=$(node -p "require('./app.json').expo.version")

# Counts each setting in every Hermes bundle under $1 and fails if one is
# missing or the localhost fallback slipped in.
check_bundle() {
    local dir=$1 ok=true found=false f platform address code fallback
    while IFS= read -r f; do
        found=true
        platform=ios
        [[ $f == */android/* ]] && platform=android
        address=$(grep -aoF "${EXPO_PUBLIC_TALON_GATEWAY#https://}" "$f" | wc -l | tr -d ' ')
        code=$(grep -aoF "$EXPO_PUBLIC_TALON_TEAM_CODE" "$f" | wc -l | tr -d ' ')
        fallback=$(grep -aoF '127.0.0.1:8787' "$f" | wc -l | tr -d ' ')
        echo "$platform: service address $address, team code $code, localhost fallback $fallback"
        if [[ $address == 0 || $code == 0 || $fallback != 0 ]]; then
            ok=false
        fi
    done < <(find "$dir" -name '*.hbc')
    $found || { echo "no .hbc bundles found in $dir" >&2; return 1; }
    $ok
}

if $check_only; then
    out=$(mktemp -d)
    trap 'rm -rf "$out"' EXIT
    npx expo export --clear --platform ios --platform android --output-dir "$out" >/dev/null
    if check_bundle "$out"; then
        echo "Bundle check passed for runtime $runtime. Nothing was published."
    else
        echo "Bundle check FAILED. Fix mobile/.env.local before publishing." >&2
        exit 1
    fi
    exit 0
fi

rm -rf dist
log=$(mktemp)
trap 'rm -f "$log"; rm -rf dist' EXIT
npx --yes eas-cli@latest update --channel production --environment production \
    --clear-cache --message "$message" --non-interactive 2>&1 | tee "$log"

group=$(grep -oE 'Update group ID[^0-9a-f]*[0-9a-f-]{36}' "$log" | grep -oE '[0-9a-f-]{36}$' | head -1 || true)

echo
echo "--- bundle check"
if ! check_bundle dist; then
    echo
    echo "Bundle check FAILED: phones on this update can't reach the service." >&2
    echo "Fix mobile/.env.local and publish again right away." >&2
    exit 1
fi

echo
echo "For the release notes:"
echo "- Mobile: runtime $runtime, channel production, update group ${group:-(see the eas output above)}"
