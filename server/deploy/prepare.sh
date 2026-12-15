#!/usr/bin/env bash
# Stage a Corvus checkout for the Docker build.
set -euo pipefail
src="${1:?Give the path to the Corvus clone.}"
deploy="$(dirname "$0")"
dest="$deploy/corvus-src"

if [[ ! -f "$src/src/bin/corvus_signin.rs" ]]; then
    echo "That Corvus clone has no sign-in service." >&2
    exit 1
fi

staged=$(mktemp -d "$deploy/.corvus-src.XXXXXXXX")
trap 'rm -rf "$staged"' EXIT
tar -C "$src" --exclude=target --exclude=.git --exclude=.env --exclude='.env.*' -cf - . |
    tar -C "$staged" -xf -
rm -rf "$dest"
mv "$staged" "$dest"
echo "Copied Corvus to $dest"
