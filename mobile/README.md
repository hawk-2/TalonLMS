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
