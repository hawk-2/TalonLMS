#!/usr/bin/env bash
set -euo pipefail

mode=$1
manifest=$2
output=${3:-}
workspace=$(mktemp -d "${TEST_TMPDIR:-${TMPDIR:-/tmp}}/talon.XXXXXXXX")
trap 'rm -rf "$workspace"' EXIT

# Follow Bazel's runfiles symlinks and use a writable tree for Bun, Buf, and Cargo.
tar -chf - -T "$manifest" | tar -xf - -C "$workspace"
case "$mode" in
    build) output="$PWD/$output" ;;
    desktop) frontend="$PWD/$output" ;;
esac
cd "$workspace"

case "$mode" in
    build)
        bun install --frozen-lockfile
        bun run build
        mkdir -p "$output"
        cp -R web/dist/. "$output/"
        ;;
    mobile)
        bun install --frozen-lockfile
        cd mobile
        bun run typecheck
        bun run lint
        bun run test
        ;;
    server)
        bun install --frozen-lockfile
        bun run test:server
        ;;
    browser)
        bun install --frozen-lockfile
        bun run test:web
        bun run test
        ;;
    desktop)
        mkdir -p web/dist
        cp -R "$frontend/." web/dist/
        # Bazel outputs are read-only, which would stop the cleanup above from deleting this copy.
        chmod -R u+w web/dist
        cargo test --locked --manifest-path desktop/crates/talon-store/Cargo.toml
        cargo test --locked --manifest-path desktop/crates/talon-grpc/Cargo.toml
        cargo check --locked --manifest-path desktop/src-tauri/Cargo.toml
        ;;
esac
