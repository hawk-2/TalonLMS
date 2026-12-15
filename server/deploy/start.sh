#!/bin/bash
# Runs the three programs together. If any one stops, stop them all so Fly restarts the machine.
set -u
corvus &
corvus-signin &
bun /app/server/gateway/gateway.mjs &
wait -n
status=$?
kill 0 2>/dev/null
exit "$status"
