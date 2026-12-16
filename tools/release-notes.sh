#!/usr/bin/env bash
# Prints the GitHub release notes for a tag: its CHANGELOG.md section, where it
# was built, and the dated commits since the previous release.
# Usage: tools/release-notes.sh v0.1.0
set -euo pipefail

tag=${1:?usage: tools/release-notes.sh vX.Y.Z}
version=${tag#v}
if ! [[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
    echo "error: $tag is not a vX.Y.Z tag" >&2
    exit 1
fi

root=$(git rev-parse --show-toplevel)
changelog="$root/CHANGELOG.md"

# The section runs from "## [X.Y.Z]" to the next "## [" heading or the link
# definitions at the bottom of the file.
section=$(awk -v v="$version" '
    index($0, "## [" v "]") == 1 { found = 1; next }
    found && (/^## \[/ || /^\[[^]]*\]: /) { exit }
    found { print }
' "$changelog")
if [[ -z ${section//[[:space:]]/} ]]; then
    echo "error: CHANGELOG.md has no entries under ## [$version]" >&2
    exit 1
fi

# The previous release is the nearest earlier v* tag, or event-start for the
# first event release, so v1.0.0 lists only work done during ForgeHacks.
range=$tag
previous=$(git describe --tags --abbrev=0 --match 'v*' --match 'event-start' "$tag^" 2>/dev/null || true)
[[ -n $previous ]] && range="$previous..$tag"

repo=${GITHUB_REPOSITORY:-hawk-2/TalonLMS}

printf '%s\n\n' "$(printf '%s\n' "$section" | sed -e '/./,$!d')"

if [[ $version == 0.* ]]; then
    echo "Prototype release, built before ForgeHacks (December 20 to 27, 2026)."
else
    if git rev-parse -q --verify 'refs/tags/event-start' >/dev/null; then
        echo "Event build. Work done during ForgeHacks is everything after the \`event-start\` tag: [event-start...$tag](https://github.com/$repo/compare/event-start...$tag)."
    else
        echo "Event build."
    fi
fi
echo

if [[ -n $previous ]]; then
    echo "## Commits since $previous"
    echo
    echo "[Full diff](https://github.com/$repo/compare/$previous...$tag)"
else
    echo "## Commits"
fi
echo
git log --reverse --no-merges --date=format:'%Y-%m-%d %H:%M %z' \
    --format='- %ad `%h` %s (%an)' "$range"
