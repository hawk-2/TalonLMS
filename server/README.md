# Talon Intelligence server

The server listens on loopback port 8790. It provides one read-only operation, `POST /v1/assist`. Existing adapter connections stay direct.

## Local setup

Run these commands from the Talon root with Node 24 and initialized submodules. Keep the generated token private. Set one independently generated token per person.

```sh
npm ci
export TALON_TOKEN="$(openssl rand -hex 32)"
export TALON_ACCOUNTS="$(node -e 'console.log(JSON.stringify([{tokenHash:require("node:crypto").createHash("sha256").update(process.env.TALON_TOKEN).digest("hex"),expiresAt:new Date(Date.now()+3600000).toISOString()}]))')"
printf '%s\n' "$TALON_TOKEN"
unset TALON_TOKEN
npm run server
```

Use the printed token in Smart Chat. The example expires after one hour. Revoke by removing the hash from the JSON array and restarting the service. The process retains only Talon token digests, expiry and rate limits. This is a single-instance development configuration. Do not log request bodies or headers. Terminate TLS for remote use and configure exact browser origins via comma-separated `TALON_ORIGINS`.

Set `VITE_TALON_URL` or `EXPO_PUBLIC_TALON_URL` to the trusted Talon origin. The default is http://127.0.0.1:8790. Android USB development can use `adb reverse tcp:8790 tcp:8790`. Configure desktop CSP for a remote deployment.

## Providers

Without a model the local provider lists up to five upcoming assignments. For model replies set `TALON_AI_URL` to an approved OpenAI-compatible chat completions endpoint, `TALON_AI_MODEL` to the model name and optionally `TALON_AI_KEY` on the server. Use HTTPS except for loopback. To implement another provider supply `{name, async answer({question,work})}` to `createTalon`. Providers receive no tools, authorization headers or account objects.

The client sends a Talon bearer credential and JSON containing `question` and `includeWork`. For opted-in requests only, it adds `X-Talon-Adapter` (corvus or merlin) and the current LMSpec package in `X-LMSpec-Authorization`. Talon forwards the package only to the selected local adapter for this request. Session renewal stays on the client. The model receives the question and at most 40 assignment titles, courses, due dates, times and statuses. Use synthetic data until school privacy requirements and provider retention have been reviewed.

Run `npm run test:server` for the HTTP contract. Run `node server/fixtures.mjs` with both current Rust adapters running in fixture mode to exercise concurrent request isolation.
