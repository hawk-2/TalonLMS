# Talon sign-in proxy

Small web service that opens Blackbaud sign-in through Scramjet so Talon web
can capture the final Blackbaud callback URL automatically.

It uses a Wisp transport (`wss://anura.pro/` by default). The Wisp relay sees
encrypted tunnel traffic; the page itself runs in a Scramjet-controlled browser
context so Talon can intercept the callback navigation and post the callback URL
back to the opener.

## Run

```sh
cd server/signin-proxy
bun install
TALON_WISP_URL=wss://anura.pro/ PORT=8788 bun server.mjs
```

Open:

```text
http://localhost:8788/?url=<url-encoded-start-sign-in-url>
```

## Configure web

Set `VITE_TALON_SIGNIN_PROXY` to this service's origin. When set, Talon web opens
sign-in through the proxy and auto-fills the callback when the proxy posts it.
