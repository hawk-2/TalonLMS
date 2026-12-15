# TalonLMS
A powerful and extensible open-source LMS.

## The mobile app

An Expo app for iOS, Android and the web, built from the Talon design. It opens on
demo records, so it needs no account and no server.

```sh
npm ci
npm run web    # in the browser
npm run ios    # on an iOS simulator; needs Xcode and CocoaPods
```

Run the checks with `npm run typecheck`, `npm run lint` and `npm test`.

## Real classes

A phone app can't speak the adapters' gRPC directly, so `server/gateway.mjs` reads
[Corvus](https://github.com/hawk-2/Corvus) (Blackbaud) and
[Merlin](https://github.com/hawk-2/merlin) (Google Classroom) and serves one JSON
snapshot. It only reads and only listens on this computer.

1. Start Corvus on port 50051 and Merlin on port 50052. Both ship a `fixture`
   profile with sample data that needs no login.
2. Run `npm run gateway`. For a live profile, set `CORVUS_GRPC_TOKEN` or
   `MERLIN_GRPC_TOKEN` to the adapter's local credential first.
3. In the app, open Settings, choose **Connect real classes**, then **Connect**.

| Setting | Default |
| --- | --- |
| `CORVUS_ADDRESS`, `MERLIN_ADDRESS` | `127.0.0.1:50051`, `127.0.0.1:50052` |
| `TALON_GATEWAY_PORT` | `8787` |
| `TALON_TIMEZONE` | `America/New_York` |
| `EXPO_PUBLIC_TALON_GATEWAY` | `http://127.0.0.1:8787`, read by the app |

The simulator and the browser reach the gateway as written. A physical phone can't,
because the gateway listens on loopback only.

The protocol files in `server/proto` are copied from
[LMSpec](https://github.com/hawk-2/LMSpec) at `664d2f9` (MIT).

## What is a stand-in

No AI model is connected. The demo's estimates and chat replies are samples from the
design. With real classes, study blocks come from a fixed scheduler and Smart Chat
is switched off. Turning work in exists only for the one demo assignment, and nothing
is uploaded.

