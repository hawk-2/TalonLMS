# TalonLMS
A powerful and extensible open-source LMS.

## The mobile app

An Expo app for iOS, Android and the web, built from the Talon design. It opens on
demo records, so it needs no account and no server. Start in the repository root.

```sh
git submodule update --init
bun install --frozen-lockfile
cd mobile
bun run web    # in the browser
bun run ios    # on an iOS simulator; needs Xcode and CocoaPods
```

Run the checks with `bun run typecheck`, `bun run lint` and `bun run test`.

## Real classes

Native iOS and Android builds call Corvus and Merlin directly over gRPC. Build with
`bun run ios` or `bun run android` after installing dependencies. Expo Go lacks the native gRPC bridge.

Start the adapters in fixture mode. The iOS simulator uses 127.0.0.1 ports 50051 (Corvus)
and 50052 (Merlin). For an Android development device connected by USB, run
`adb reverse tcp:50051 tcp:50051` and `adb reverse tcp:50052 tcp:50052`.
In Settings choose **Connect real classes**. Leave tokens blank for fixtures.
Enter a Google access token or a Blackbaud session. Native clients store credentials in Expo SecureStore. Set `EXPO_PUBLIC_CORVUS_INSTANCE` to the configured school ID (default `hunterschools`). Renew expired credentials on the client.
Disconnect removes them.

For other deployments set `EXPO_PUBLIC_CORVUS_ADDRESS` and
`EXPO_PUBLIC_MERLIN_ADDRESS` to reachable host:port values before bundling.
Only 127.0.0.1 uses plaintext. Other hosts require TLS with trusted certificates.
The stock loopback adapters are not reachable over Wi-Fi from a phone.
Run `bun run schema` after updating the LMSpec submodule. The mobile launch, test, and typecheck scripts also generate the descriptors.

### Expo web

Set `EXPO_PUBLIC_MERLIN_WEB_URL` or `EXPO_PUBLIC_CORVUS_WEB_URL` to an adapter that directly supports binary gRPC-Web and allows the app origin via CORS. Remote endpoints require HTTPS. The current native-only servers do not implement this protocol. Web uses demo data when neither endpoint is configured. Browser tokens remain in memory until reload or disconnect.

## Smart Chat

Choose **Intelligence → Smart Chat**. In demo mode choose **Use Talon server** to leave the sample conversation. Configure [Talon Intelligence](../server/README.md) and set `EXPO_PUBLIC_TALON_URL` to the trusted server origin. Type the Talon token in the app. It stays in memory. Selecting a source also sends a per-request package for that adapter, using the connected credential. Context stays off until selected.

The demo estimates and sample replies are examples. Live study blocks use a fixed scheduler. Turning work in only changes a demo assignment on the device.

## Publishing an update

Installed builds get JavaScript changes over the air from the `production` channel of the EAS project `@higher111/talon`. Each update is a tagged release (see [Releases](../README.md#releases)). Once the release's tag is checked out, run

```sh
mobile/scripts/publish-update.sh "what changed"
```

from anywhere in the repository. It refuses to publish unless HEAD is the tag `v<version>` for the `version` in `app.json` and the tracked files are clean. It loads `mobile/.env.local` into the shell, publishes with `--clear-cache` as `vX.Y.Z: what changed`, then checks that the iOS and Android bundles contain the service address and team code and not the `127.0.0.1:8787` fallback. If the check fails, fix `.env.local` and publish again at once, because phones on that update can't reach the service. Finally it adds the runtime and update group to the tag's GitHub release. Run `mobile/scripts/publish-update.sh --check-only` first to bundle and check without publishing.

`version` in `app.json` is the release version, and Settings shows it. `runtimeVersion` is a separate fixed string, so releases that only change JavaScript keep reaching every installed build. An update reaches only builds with the same runtime. Change `runtimeVersion` only when you make a new native build, which you need after adding or upgrading a package with native code; that cuts older builds off from later updates. Change it with the event build's first native build too, so prototype builds on testers' phones and event builds never load each other's updates.
