## Hosted Corvus gateway on Fly.io

The Fly app runs Corvus, its sign-in service, and the gateway in [server/gateway](gateway). The image needs a Corvus checkout that includes the `corvus-signin` binary. Run from the Talon root:

```sh
git clone --branch phone-signin https://github.com/hawk-2/Corvus.git ../corvus-signin
git -C ../corvus-signin checkout --detach 6f79f6b9df06c553c92449926e36663300318081
server/deploy/prepare.sh ../corvus-signin
flyctl deploy . --config server/deploy/fly.toml --dockerfile server/deploy/Dockerfile
```

To build the same image locally, run `docker build -f server/deploy/Dockerfile -t talon-gateway .` after preparation. To run the gateway against local adapters, use `bun run --cwd server gateway`.


For a separate web deployment, set `TALON_GATEWAY_WEB_ORIGINS` on the hosted gateway to a comma-separated list of exact web origins (scheme, host, and port, with no trailing slash). Browsers on those origins can call the Blackbaud sign-in, snapshot, assignment, and Chat routes. The web deployment forwards requests from its own origin.

The assignment endpoint reads full instructions with LMSpec `GetAssignment`. Progress updates are available when Corvus advertises `GetStudentAssignment` and `UpdateStudentProgress` with permission to write the `progress` field. Deploy the updated gateway before using either feature in the web client.

### Corvus gRPC on Fly

The Fly gateway forwards LMSpec service paths such as `/lmspec.classroom.v1.ClassroomService/GetAssignment` to Corvus. Native gRPC and binary gRPC-Web use the same HTTPS hostname and port 443. A new LMSpec method in Corvus uses the same relay without a new HTTP route.

Send the Talon team code as `authorization: Bearer …` and the signed-in student's session as `x-talon-blackbaud-session`. The gateway constructs the LMSpec authorization metadata for the configured school. Browser clients on separate origins use the same origin allowlist as the JSON API.

### Cloud storage for the focus workspace

Set `DATABASE_URL` and `REDIS_URL` as secrets on the existing gateway app. Use the connection URLs and TLS settings supplied by the database providers.

Postgres stores hosted LMS snapshots and backups of planner blocks, estimates, and seen items. Talon verifies the Blackbaud identity before accessing a student's backups. The existing focus routes use Postgres for sessions, difficulty estimates, suggestions, surveys, and nightly reports. On first use, they seed the database from the existing `TALON_FOCUS_DATA` file, if present. Runs without `DATABASE_URL` continue to use the file.

Redis serves the existing `/v1/leaderboard` response from the focus session scores. It expires each overnight round at 8 a.m. on its closing day in `TALON_TIMEZONE` (default America/New_York). Older round requests return an empty board, while session and report data remain available. Date-only leaderboard requests expire at local midnight.

## Gateway health checks

Use `GET /healthz` for process liveness. Fly routes traffic using `GET /readyz`, which checks that both Corvus and its sign-in service accept TCP connections. Each probe times out after one second. Requests share results for two seconds. A failed probe returns HTTP 503 without identifying the failed service. These checks do not contact a school or verify credentials.
