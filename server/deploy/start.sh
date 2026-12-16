#!/bin/bash
# Runs the three programs together. If any one stops, stop them all so Fly restarts the machine.
set -u
# Fly mounts the data volume owned by root. Give it to bun, then rerun this script as bun.
if [ "$(id -u)" = 0 ]; then
    mkdir -p /data/talon && chown bun:bun /data/talon
    export HOME=/home/bun
    if command -v setpriv >/dev/null; then
        exec setpriv --reuid=bun --regid=bun --init-groups "$0" "$@"
    fi
    exec su -s /bin/bash bun -c "$0"
fi
corvus &
corvus-signin &
bun /app/server/gateway/gateway.mjs &
wait -n
status=$?
kill 0 2>/dev/null
exit "$status"
