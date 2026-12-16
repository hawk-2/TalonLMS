#!/usr/bin/env bash
# Checks that a release is ready, shows its notes and creates the annotated tag.
# It never pushes: pushing the tag is what publishes the GitHub release.
# Usage: tools/release.sh 0.1.0
set -euo pipefail

version=${1:?usage: tools/release.sh X.Y.Z}
version=${version#v}
tag="v$version"
root=$(git rev-parse --show-toplevel)
cd "$root"

if ! [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
    echo "error: $version is not a semver version like 0.1.0" >&2
    exit 1
fi
if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
    echo "error: $tag already exists" >&2
    exit 1
fi
if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
    echo "error: commit or discard your changes first; the tag must match what was committed" >&2
    exit 1
fi
app_version=$(node -p "require('./mobile/app.json').expo.version")
if [[ $app_version != "$version" ]]; then
    echo "error: mobile/app.json says $app_version; run tools/bump-version.sh $version and commit first" >&2
    exit 1
fi
if ! grep -qE "^## \[$version\] - [0-9]{4}-[0-9]{2}-[0-9]{2}$" CHANGELOG.md; then
    echo "error: CHANGELOG.md needs a heading '## [$version] - YYYY-MM-DD' with the release's entries" >&2
    exit 1
fi

branch=$(git rev-parse --abbrev-ref HEAD)
upstream=$(git rev-parse --abbrev-ref --symbolic-full-name '@{upstream}' 2>/dev/null || true)
if [[ -n $upstream ]] && [[ -n $(git log --oneline "$upstream..HEAD") ]]; then
    echo "warning: $branch has commits that $upstream doesn't; pushing the tag publishes them too" >&2
fi

# Build the notes against a temporary tag so the preview matches what CI writes.
git tag "$tag"
trap 'git tag -d "$tag" >/dev/null 2>&1 || true' EXIT
notes=$(tools/release-notes.sh "$tag")
git tag -d "$tag" >/dev/null
trap - EXIT

echo "----- release notes for $tag -----"
printf '%s\n' "$notes"
echo "----------------------------------"
echo "Tag $tag on $(git log -1 --format='%h %s')"
read -r -p "Create the tag? [y/N] " answer
[[ $answer == [yY] ]] || { echo "Stopped. Nothing was tagged."; exit 1; }

git tag -a "$tag" -m "Talon $tag"
echo "Created $tag. Publish the release with:"
echo "  git push origin $tag"
echo "Then ship it to phones with mobile/scripts/publish-update.sh \"what changed\""
