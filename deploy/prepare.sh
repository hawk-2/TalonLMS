#!/bin/sh
# Copies the Corvus source, with its phone sign-in service, into deploy/corvus-src so the
# image build can compile it. Usage: deploy/prepare.sh /path/to/Corvus
set -eu
src="${1:?Give the path to the Corvus clone.}"
dest="$(dirname "$0")/corvus-src"
rm -rf "$dest"
mkdir -p "$dest"
rsync -a --exclude target --exclude .git --exclude .env "$src"/ "$dest"/
test -f "$dest/src/bin/corvus_signin.rs" || { echo "That Corvus clone has no sign-in service."; exit 1; }
echo "Copied Corvus to $dest"
