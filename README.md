# Talon

Talon helps students plan homework and review what they learn.

```sh
bun install
bun run dev
bun run test
bun run typecheck
bun run build
```

Browser tests use Playwright's Chromium; install it with `bunx playwright install chromium`, or set `CHROMIUM_PATH` to an installed Chrome executable.

## Libraries

Talon builds from checked-in snapshots so it can run without sibling repositories. Each package has its own entry point, tests and license. Use the standalone repositories for library changes and update the corresponding snapshot and revision together.

| Library | Responsibility | Source revision |
| --- | --- | --- |
| [@hawk2/weaver](packages/weaver/README.md) | Schedule tasks around fixed events and replan | `4309dd1482dd7c5c7ca01be457ab17632d599e55` |
| [@hawk2/myna](packages/myna/README.md) | Call AI models and validate replies | `165c43f8f7ac98b243f595f67388756705860988` |
| [@hawk2/osprey](packages/osprey/README.md) | Link school accounts and load homework | `527a6fd39fb31616eaa7a7340da85f94acef339f` |
| [@hawk2/rook](packages/rook/README.md) | Handle gateway requests, access checks and storage | `7de8356e179dca3cf1e79b74770003c5d0d79bdd` |

The [Alula theme](https://github.com/hawk-2/alula/blob/ea7f236a881e6dda6b174249fb8a07632ef3d4f3/packages/alula/src/talon.ts) supplies day and night colors, typography, responsive spacing and controls. Keep the source in Alula. The web build imports its copy from `web/vendor/alula/talon.ts`. Keep screen-specific layouts in `web/src/ui`.

## Use it on your own homework

```bash
bun run build && bun server/live/main.ts
```

This serves the app at `http://127.0.0.1:4190/`, on this computer only. It opens by asking you to link Blackbaud or Google Classroom. You can also add homework by hand, or turn on mock data to look around as a made-up student. Mock data only lasts for the tab you turned it on in. Once a school is linked, mock data is only available after you sign out in Settings. Mock data and your own plans are saved separately.

A copy of the app hosted as plain files offers mock data and adding homework by hand. It can link Blackbaud too, with the setup under [Put it on a website](#put-it-on-a-website).

Settings come from the environment, and all of them are optional:

- `TALON_GATEWAY` connects Blackbaud. `TALON_TEAM_CODE` is only for a school service that asks for one.
- `MERLIN_BIN` is the folder with the built `merlin` and `merlin-login`, which read Google Classroom.
- `GOOGLE_CLIENT_FILE` is the desktop app file from Google Cloud that `merlin-login` signs in with. It's `~/.merlin/client.json` if you don't set it.
- `MODEL_KEY` turns on quizzes, rated estimates and test dates read by a model. If the local helper has no key, set `TALON_AI` to a trusted model service URL. With neither setting, estimates use fixed numbers and there's no quiz.

For Blackbaud, Talon opens the school's own sign-in page in a separate Chrome window and waits for the address it ends on. For Google, it opens Google's page in your browser. It doesn't read either page or your password. Both logins are saved in `~/.talon`, readable by your user only, and never reach the web page. **Sign out** in Settings deletes that account's login; delete `~/.talon/chrome` to clear the Blackbaud window's own cookies too. Plans stay in the browser you made them in.

## Install it

On a computer, open Talon in Chrome and press the install icon in the address bar. On an iPhone, open it in Safari and choose Share, then Add to Home Screen. Link your school inside the installed app, because an iPhone keeps its data separate from Safari's. Talon needs a connection to open.


## Put it on a website

Deploy this repository from its root. [vercel.json](vercel.json) builds `web/dist` and forwards `/api/` to the [Fly gateway](server/README.md). Set `TALON_RELAY=wss://talon-wisp.fly.dev/` in the production project for hosted login. The site origin must appear in `RELAY_ORIGINS` on the relay.

A website can't open a separate Chrome window, so Blackbaud's sign-in page opens in a new tab on Talon's own address. [Scramjet](https://github.com/MercuryWorkshop/scramjet) loads the page there, and [Epoxy](https://github.com/MercuryWorkshop/epoxy-tls) encrypts its traffic inside the browser and checks Blackbaud's certificate. A relay in `server/relay` passes the encrypted bytes along using the Wisp protocol, so it can see which servers the browser talks to but can't read the password. A relay that swaps in its own certificate is refused before anything is sent. The page runs on Talon's address, so you still have to trust the site that hosts it.

It needs three things:

1. The relay. `server/relay/fly.toml` runs it on Fly. `RELAY_ORIGINS` lists the sites that may use it, and it can reach any public server but no private network.
2. A build that knows the relay's address: `TALON_RELAY=wss://your-relay.example/ bun run build`.
3. A host that forwards `/api/` to the school service, so the browser only talks to one site.

The student only needs their school account. The school login is kept in that browser until they sign out in Settings. Google Classroom can't be linked from a website yet.

Scramjet, its controller and Epoxy are licensed under AGPL-3.0. Their source is at the links above.

## Hosted model service

The web app checks `/ai/healthz` before enabling model features. Vercel forwards that check to `/healthz` on the Fly service and forwards `/estimate`, `/quiz` and `/test-dates` unchanged. These endpoints share a daily request limit. A rough estimate can be retried when the service becomes available. A student’s own adjustment takes precedence.

Keep `MODEL_KEY` in the service secrets and list trusted web origins in `AI_ORIGINS`. Build from the repository root with `bun build server/ai/main.ts --target=bun --outfile server/ai/dist/main.js`. The Docker build context is `server/ai/`.

## Embed the hosted app

Serve the built site over HTTPS. Allow only trusted parents in the host's Content-Security-Policy, for example `frame-ancestors 'self' https://portal.example`. Remove any conflicting X-Frame-Options header on the app. The local helper allows same-origin framing only.

```html
<iframe src="https://talon.example/" title="Talon" width="100%" height="800"></iframe>
```

With hosted linking configured, enter your username and choose **Copy sign-in link instead** to skip the proxy. Select and copy the link, open it in another tab, then paste the final Blackbaud callback address into the original frame. Keep both addresses private. The attempt expires after ten minutes. Browsers may isolate embedded storage from the standalone site. When browser storage is blocked, the login lasts only until the frame reloads.
