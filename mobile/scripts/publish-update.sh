#!/usr/bin/env bash
# Publishes an over-the-air update to the production channel with the settings
# from mobile/.env.local, then checks that the bundle carries them.
# Every published update is a tagged release: HEAD must be the tag v<version>
# for the version in app.json (see tools/bump-version.sh and tools/release.sh).
# Usage, from anywhere in the repo:
#   mobile/scripts/publish-update.sh "what changed"   # published as "vX.Y.Z: what changed"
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
    echo 'usage: mobile/scripts/publish-update.sh "what changed"' >&2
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

version=$(node -p "require('./app.json').expo.version")
runtime=$(node -p "const r = require('./app.json').expo.runtimeVersion; typeof r === 'string' ? r : ''")
if [[ -z $runtime ]]; then
    echo "error: app.json needs runtimeVersion as a plain string, like \"1.0.0\"" >&2
    exit 1
fi
tag="v$version"
message="$tag: ${message#"$tag: "}"

if ! $check_only; then
    if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
        echo "error: commit or discard your changes first; phones must get exactly what $tag holds" >&2
        exit 1
    fi
    if [[ $(git rev-parse HEAD) != $(git rev-parse -q --verify "refs/tags/$tag^{commit}" || true) ]]; then
        echo "error: HEAD isn't $tag. Start a release with tools/bump-version.sh, tag it with tools/release.sh," >&2
        echo "       or check out $tag to publish it again." >&2
        exit 1
    fi
fi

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

line="- Mobile: $tag, runtime $runtime, channel production, update group ${group:-(see the eas output above)}"
echo
echo "For the release notes:"
echo "$line"

# Add the update to the tag's GitHub release, if it has been published.
if [[ -n $group ]] && command -v gh >/dev/null && notes=$(gh release view "$tag" --json body --jq .body 2>/dev/null); then
    if [[ $notes != *"$group"* ]]; then
        printf '%s\n\n%s\n' "$notes" "$line" | gh release edit "$tag" --notes-file - >/dev/null &&
            echo "Added the update group to the $tag release."
    fi
else
    echo "No GitHub release for $tag yet. Push the tag, then add the line above to its notes."
fi
