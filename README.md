# TalonLMS

The current app lives in [production](production/README.md). Run `cd production`, `bun install --frozen-lockfile`, then `bun run dev`. Build from that directory and publish `web/dist` at the site root. The UI, server, extension and four packages came from `hawk-2/talonLMS-prod@536dcf1`. The packages match `hawk-2/talon-libs@da8685f`. Make future changes here.

## Setup for the existing desktop, mobile and legacy web clients

Install Bun 1.4.5 and Bazelisk. Bazelisk reads the Bazel version from `.bazelversion`. Install Node 24 for the Expo, Vite and Playwright CLIs. From the repository root:

```sh
git submodule update --init
bun install --frozen-lockfile
bazelisk build //:web
bazelisk test //:mobile_test //:server_test
bun run playwright install chromium
bazelisk test //:browser_test
```

The Bazel web build writes to `bazel-bin/web/dist`. The targets use the host tools and can download locked dependencies. On a machine with Rust and the Tauri system dependencies, run `bazelisk test //:desktop_test` to check the desktop shell and Rust crates.

## Web

Initialize the [Alula](https://github.com/hawk-2/alula) and [LMSpec](https://github.com/hawk-2/LMSpec) submodules with `git submodule update --init` before building. Web and desktop import the upstream Lit components and typed tokens directly. Buf builds the shared wire descriptors from LMSpec’s Academic and Classroom services using its own dependency lockfile. To advance both pins to upstream main, run `git submodule update --remote external/alula external/LMSpec`, test, and commit the updated gitlinks.

From the repository root, run `bun run dev`. Open http://localhost:5173.

After sign-in, the web app plans around your live Blackbaud records. Tonight shows your plan for tonight with time estimates, the focus timer, and last night's report. Classroom includes assignments and announcements. Plan shows your current week and suggested study blocks. Leaderboard ranks tonight's focus sessions. Talon has no chat.

Run `bun run build` to check TypeScript and write to `web/dist` for local Tauri builds.

In the **Blackbaud** card on the right in **Settings**, enter your school username or email and Talon team code. Open Blackbaud in a new tab, sign in, then copy the full Blackbaud callback URL from the address bar and paste it into Talon. Talon opens Home as soon as sign-in is confirmed and refreshes classes in the background. Talon saves the sign-in in this browser so it can restore your session after reload. Sign out to clear it and remove the current class records and study blocks.

The web client defaults to the Talon gateway at `https://talon-hawk2.fly.dev`. Vite proxies gateway calls during development. Set `VITE_TALON_GATEWAY` to use another trusted gateway. For a production web build on a separate origin, [configure that origin on the gateway](server/README.md#hosted-corvus-gateway-on-flyio).

Run `tools/deploy-web.sh` to build the web app and deploy it to https://talon-mock.vercel.app. It needs a Vercel login with access to the project. The site forwards gateway calls through its own address ([web/vercel.json](web/vercel.json)), so it doesn't need a gateway origin entry. Set `TALON_VERCEL_PROJECT` and `TALON_VERCEL_SCOPE` to deploy somewhere else.

## Mobile

[Expo app, direct gRPC and gRPC-Web](mobile/README.md) — run the mobile commands from `mobile/`.

## Desktop

Install the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) and run `bun run desktop` from the root. The shell runs the same live workspace and Blackbaud sign-in as the web browser. The development shell uses Vite’s Fly proxy. A packaged build connects directly to Fly and needs its webview origin in the gateway allowlist. `server/deploy/fly.toml` allows `tauri://localhost`, which macOS and Linux builds use. Windows builds use `http://tauri.localhost`, which isn't allowed yet. Blackbaud sign-in opens in the system browser, and you paste the callback URL back into Talon.

To build a macOS app, run `(cd desktop && ../node_modules/.bin/tauri build --bundles app)`. It's written to `desktop/src-tauri/target/release/bundle/macos`. The app isn't signed or notarized.

Calamus tracks `main`. To refresh both desktop lockfiles, run `cargo update -p calamus --manifest-path desktop/crates/talon-store/Cargo.toml` and `cargo update -p calamus --manifest-path desktop/src-tauri/Cargo.toml` from the repository root.

Run `cargo test --manifest-path desktop/crates/talon-store/Cargo.toml` to check persistence independently.

## Direct adapter connections

Open **Settings → Connected classes** to read Google Classroom assignments and announcements from a direct adapter. Blackbaud uses the Fly gateway.

- **Web** — Set `VITE_MERLIN_WEB_URL` before starting Vite or building. Each URL must point to an adapter serving binary gRPC-Web with CORS for your origin. Remote URLs require HTTPS. Enter optional credentials in Settings. Never include tokens in Vite variables. The stock native gRPC endpoints do not support browser requests.
- **Desktop** — Start Merlin on loopback port 50052 and Corvus on 50051. Enter the current Google access token or Blackbaud session in Settings. Leave credentials blank for fixtures. Native calls use HTTP/2 directly.
- **Mobile** — See [native and Expo web setup](mobile/README.md). All clients use the same [LMSpec descriptors and data mapping](mobile/lmspec).

Live clients send the current school credential as a per-RPC [LMSpec authorization package](https://github.com/hawk-2/LMSpec/blob/main/docs/authorization.md). Set `VITE_CORVUS_INSTANCE` to match the Corvus deployment (default `hunterschools`). The client owns credential renewal. Blackbaud sign-in and renewal credentials stay in browser local storage until sign-out or expiration. Use trusted endpoints only.

[Configure server-side Intelligence and Smart Chat, or deploy the Corvus gateway to Fly.io](server/README.md)

## Releases

Talon uses one version for the whole repository, tagged `vX.Y.Z`. `0.x` releases are the prototype built before ForgeHacks and are published as pre-releases. The event build starts at `v1.0.0`.

1. Add entries under Unreleased in [CHANGELOG.md](CHANGELOG.md) as you go.
2. Run `tools/bump-version.sh X.Y.Z`. It sets the version in `mobile/app.json` and `mobile/package.json` and moves the Unreleased entries under a new `## [X.Y.Z] - YYYY-MM-DD` heading. Commit that to the branch you're releasing.
3. From a clean checkout of that commit, run `tools/release.sh X.Y.Z`. It checks that the changelog and the app version match, prints the release notes and asks before creating the annotated tag. It doesn't push.
4. Push the tag with `git push origin vX.Y.Z`. The Release workflow publishes the GitHub release with the changelog section and a line saying whether it's a prototype or event build.
5. Ship it to phones with `mobile/scripts/publish-update.sh "what changed"`. It refuses unless HEAD is the tag, publishes the update as `vX.Y.Z: what changed`, and adds the update group to the GitHub release.

Use a patch version (0.2.1) for fixes and a minor version (0.3.0) for each test-run cycle's new features. Phones show the version they're running in Settings, under App updates.

Run `tools/release-notes.sh vX.Y.Z` to see a tag's notes without the workflow.

When the event rebuild starts at noon ET on December 20, tag its first commit with `git tag -a event-start -m "ForgeHacks build starts"` and push the tag. Every event release then links to the full `event-start` diff.

Every mobile update is a release. See [Publishing an update](mobile/README.md#publishing-an-update).
