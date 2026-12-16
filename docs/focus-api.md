# Focus API (prototype)

All routes are on the gateway. Every request sends the existing team credential, `Authorization: Bearer <team code>`, plus `X-Talon-Student: <install id>`, a random ID each phone makes on first launch. Types are in `mobile/src/data/focus-types.ts`. Bodies and replies are JSON. Errors reply `{ "error": "<message>" }` with a 4xx or 5xx status.

- `POST /v1/focus/sessions` body `{ summary: SessionSummary, displayName: string, group: string }` replies 204. Posting the same `summary.id` again replaces it.
- `PUT /v1/focus/current` body `{ session: FocusSession | null }` replies 204. The phone sets this when a session starts, changes or ends.
- `GET /v1/focus/current` replies `{ session: FocusSession | null }` for the calling student. The browser extension polls it.
- `GET /v1/leaderboard?group=<group>&date=<YYYY-MM-DD>` replies `Leaderboard`. Rows are ranked by rating (nulls last, then minutes worked). `formulasPending` is true while ratings can't be computed. Students below `MIN_RANKED_T0` minutes have `qualifies: false`.
- `POST /v1/difficulty` body `{ assignment: { id, title, course, instructions?, resources? } }` replies `DifficultyEstimate`. Cached by assignment ID. If the model is unavailable, D = 5 and `fallback: true`.
- `POST /v1/plan/event` body `{ text: string, date: string, now: string }` replies `PlanEventReply`. The model's output is validated against the `PlanEvent` union; anything invalid becomes `{ event: null, explanation }`.

Storage for the prototype is a JSON file (path from `TALON_FOCUS_DATA`, default `./focus-data.json`) so it runs the same under Bun and Node. The group for the mock is `mock`.
