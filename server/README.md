# Talon Intelligence server

The server listens on loopback port 8790. It provides one read-only operation, `POST /v1/assist`. Existing adapter connections stay direct.

## Local setup

Run these commands from the Talon root with Bun and initialized submodules. Keep the generated token private. Set one independently generated token per person.

```sh
bun install --frozen-lockfile
export TALON_TOKEN="$(openssl rand -hex 32)"
export TALON_ACCOUNTS="$(bun -e 'console.log(JSON.stringify([{tokenHash:require("node:crypto").createHash("sha256").update(process.env.TALON_TOKEN).digest("hex"),expiresAt:new Date(Date.now()+3600000).toISOString()}]))')"
printf '%s\n' "$TALON_TOKEN"
unset TALON_TOKEN
bun run server
```

Use the printed token in Smart Chat. The example expires after one hour. Revoke by removing the hash from the JSON array and restarting the service. The process retains only Talon token digests, expiry and rate limits. This is a single-instance development configuration. Do not log request bodies or headers. Terminate TLS for remote use and configure exact browser origins via comma-separated `TALON_ORIGINS`.

Set `VITE_TALON_URL` or `EXPO_PUBLIC_TALON_URL` to the trusted Talon origin. The default is http://127.0.0.1:8790. Android USB development can use `adb reverse tcp:8790 tcp:8790`. Configure desktop CSP for a remote deployment.

## Providers

Without a model the local provider lists up to five upcoming assignments. For model replies set `TALON_AI_URL` to an approved OpenAI-compatible chat completions endpoint, `TALON_AI_MODEL` to the model name and optionally `TALON_AI_KEY` on the server. Use HTTPS except for loopback. To implement another provider supply `{name, async answer({question,work})}` to `createTalon`. Providers receive no tools, authorization headers or account objects.

The client sends a Talon bearer credential and JSON containing `question` and `includeWork`. For opted-in requests only, it adds `X-Talon-Adapter` (corvus or merlin) and the current LMSpec package in `X-LMSpec-Authorization`. Talon forwards the package only to the selected local adapter for this request. Session renewal stays on the client. The model receives the question and at most 40 assignment titles, courses, due dates, times and statuses. Use synthetic data until school privacy requirements and provider retention have been reviewed.

Run `bun run test:server` for the HTTP contract. Run `bun server/fixtures.mjs` with both current Rust adapters running in fixture mode to exercise concurrent request isolation.


## Hosted Corvus gateway on Fly.io

The Fly app runs Corvus, its phone sign-in service, and the gateway in [server/gateway](gateway). The image needs a Corvus checkout that includes the `corvus-signin` binary. Run from the Talon root:

```sh
server/deploy/prepare.sh /path/to/Corvus
flyctl deploy . --config server/deploy/fly.toml --dockerfile server/deploy/Dockerfile
```

To build the same image locally, run `docker build -f server/deploy/Dockerfile -t talon-gateway .` after preparation. To run the gateway against local adapters, use `bun run --cwd server gateway`.


For a separate web deployment, set `TALON_GATEWAY_WEB_ORIGINS` on the hosted gateway to a comma-separated list of exact web origins (scheme, host, and port, with no trailing slash). Browsers on those origins can call the Blackbaud sign-in, snapshot, assignment, and Chat routes using the same team code as mobile. Vite development proxies these calls, so its origin does not need to be listed.

The assignment endpoint reads full instructions with LMSpec `GetAssignment`. Progress updates are available when Corvus advertises `GetStudentAssignment` and `UpdateStudentProgress` with permission to write the `progress` field. Deploy the updated gateway before using either feature in the web or desktop client.

### Corvus gRPC on Fly

The Fly gateway forwards LMSpec service paths such as `/lmspec.classroom.v1.ClassroomService/GetAssignment` to Corvus. Native gRPC and binary gRPC-Web use the same HTTPS hostname and port 443. A new LMSpec method in Corvus uses the same relay without a new HTTP route.

Send the Talon team code as `authorization: Bearer …` and the signed-in student's session as `x-talon-blackbaud-session`. The gateway constructs the LMSpec authorization metadata for the configured school. Browser clients on separate origins use the same origin allowlist as the JSON API.

### Cloud storage for the focus workspace

Set `DATABASE_URL` and `REDIS_URL` as secrets on the existing gateway app. Use the connection URLs and TLS settings supplied by the database providers.

Postgres stores hosted LMS snapshots and mobile backups of planner blocks, estimates, and seen items. Talon verifies the Blackbaud identity before accessing a student's backups. The existing focus routes use Postgres for sessions, difficulty estimates, suggestions, surveys, and nightly reports. On first use, they seed the database from the existing `TALON_FOCUS_DATA` file, if present. Runs without `DATABASE_URL` continue to use the file.

Redis serves the existing `/v1/leaderboard` response from the focus session scores. It expires each overnight round at 8 a.m. on its closing day in `TALON_TIMEZONE` (default America/New_York). Older round requests return an empty board, while session and report data remain available. Date-only leaderboard requests expire at local midnight.
