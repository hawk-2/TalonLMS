# TalonLMS

## Setup and checks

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

The [Figma Overview](https://www.figma.com/design/HSWu8sOPm58Si27e2Wajfc/?node-id=19-1210) uses demo assignments. Search by course, review the suggested Algebra II block and save it in this browser. Classroom, Planner, Intelligence and Settings are partial views. The week and list views use a fixed demo week. Custom study blocks persist in browser storage. Native mobile reads live adapters directly over gRPC.

Run `bun run build` to check TypeScript and write to `web/dist` for local Tauri builds.

## Mobile

[Expo app, direct gRPC and gRPC-Web](mobile/README.md) — run the mobile commands from `mobile/`.

## Desktop preview

Install the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) and run `bun run desktop` from the root. The shell loads the web client and saves the demo block in a Calamus database in the app data directory. Use disposable data while Calamus is in pre-alpha.

Calamus tracks `main`. To refresh both desktop lockfiles, run `cargo update -p calamus --manifest-path desktop/crates/talon-store/Cargo.toml` and `cargo update -p calamus --manifest-path desktop/src-tauri/Cargo.toml` from the repository root.

Run `cargo test --manifest-path desktop/crates/talon-store/Cargo.toml` to check persistence independently.

## Direct adapter connections

Open **Settings → Connected classes** to read assignments and announcements without an intermediary. The panels clear when you leave Settings. The rest of the web workspace remains a demo.

- **Web** — Set `VITE_MERLIN_WEB_URL` and/or `VITE_CORVUS_WEB_URL` before starting Vite or building. Each URL must point to an adapter serving binary gRPC-Web with CORS for your origin. Remote URLs require HTTPS. Enter optional credentials in Settings. Never include tokens in Vite variables. The stock native gRPC endpoints do not support browser requests.
- **Desktop** — Start Merlin on loopback port 50052 and Corvus on 50051. Enter the current Google access token or Blackbaud session in Settings. Leave credentials blank for fixtures. Native calls use HTTP/2 directly.
- **Mobile** — See [native and Expo web setup](mobile/README.md). All clients use the same [LMSpec descriptors and data mapping](mobile/lmspec).

Live clients send the current school credential as a per-RPC [LMSpec authorization package](https://github.com/hawk-2/LMSpec/blob/main/docs/authorization.md). Set `VITE_CORVUS_INSTANCE` to match the Corvus deployment (default `hunterschools`). The client owns credential renewal. Credentials entered in web and desktop Settings are cleared when leaving that view. Use trusted endpoints only.

[Configure server-side Intelligence and Smart Chat, or deploy the Corvus gateway to Fly.io](server/README.md)

## Trying the demo workspace

In Classroom, select the energy transfer lab and choose **Open submission**. Web and desktop use the mobile submission state machine. Draft text, comments, links and file metadata stay in local storage. The receipt is simulated and no files are uploaded. If the browser reports a lost connection, use **Check status** before retrying.

In Intelligence, edit the time estimates, review the proposed schedule and choose which blocks to save. Smart Chat starts with sample conversations. Switching to the optional [Talon service](server/README.md) requires a separate Talon token. Assignment context is opt-in per source.
