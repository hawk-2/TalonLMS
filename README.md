# TalonLMS

## Web

Initialize the [Alula](https://github.com/hawk-2/alula) submodule with `git submodule update --init` before building. Web and desktop import the upstream Lit components and typed tokens directly. To advance the pin to upstream main, run `git submodule update --remote external/alula`, test, and commit the updated gitlink.

From the repository root with Node 24, run `npm ci` and `npm run dev`. Open http://localhost:5173.

The [Figma Overview](https://www.figma.com/design/HSWu8sOPm58Si27e2Wajfc/?node-id=19-1210) uses demo assignments. Search by course, review the suggested Algebra II block and save it in this browser. Classroom, Planner, Intelligence and Settings are partial views. The week and list views use a fixed demo week. Custom study blocks persist in browser storage. Native mobile reads live adapters directly over gRPC.

Run `npm run build` to check TypeScript and build web/dist. Run `npx playwright install chromium` once before `npm test`.

## Mobile

[Expo app, native gRPC and optional browser gateway](mobile/README.md) — run the mobile commands from `mobile/`.

## Desktop preview

Install the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) and run `npm ci` then `npm run desktop` from the root. The shell loads the web client and saves the demo block in a Calamus database in the app data directory. Use disposable data while Calamus is in pre-alpha.

Run `cargo test --manifest-path desktop/crates/talon-store/Cargo.toml` to check persistence independently.
