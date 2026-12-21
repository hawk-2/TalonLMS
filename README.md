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

## Use it on your own homework

```bash
bun run build && bun server/live/main.ts
```

This serves the app at `http://127.0.0.1:4190/`, on this computer only. It opens by asking you to link Blackbaud or Google Classroom. You can also pick mock data there, which opens a made-up student, or add homework by hand. Once a school is linked, mock data is only available after you sign out in Settings. Mock data and your own plans are saved separately.

A copy of the app hosted as plain files can't link a school, so it offers mock data and adding homework by hand.

Settings come from the environment, and all of them are optional:

- `TALON_GATEWAY` and `TALON_TEAM_CODE` connect Blackbaud.
- `MERLIN_BIN` is the folder with the built `merlin` and `merlin-login`, which read Google Classroom.
- `GOOGLE_CLIENT_FILE` is the desktop app file from Google Cloud that `merlin-login` signs in with. It's `~/.merlin/client.json` if you don't set it.
- `MODEL_KEY` turns on quizzes, rated estimates and test dates read by a model. Without it, estimates use fixed numbers and there's no quiz.

For Blackbaud, Talon opens the school's own sign-in page in a separate Chrome window and waits for the address it ends on. For Google, it opens Google's page in your browser. It doesn't read either page or your password. Both logins are saved in `~/.talon`, readable by your user only, and never reach the web page. **Sign out** in Settings deletes that account's login; delete `~/.talon/chrome` to clear the Blackbaud window's own cookies too. Plans stay in the browser you made them in.
