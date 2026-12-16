# Focus API (prototype)

All routes are on the gateway. Every request sends the existing team credential, `Authorization: Bearer <team code>`, plus `X-Talon-Student: <install id>`, a random ID each phone makes on first launch. Types are in `mobile/src/data/focus-types.ts`. Bodies and replies are JSON. Errors reply `{ "error": "<message>" }` with a 4xx or 5xx status.

- `POST /v1/focus/sessions` body `{ summary: SessionSummary, displayName: string, group: string }` replies 204. Posting the same `summary.id` again replaces it.
- `PUT /v1/focus/current` body `{ session: FocusSession | null }` replies 204. The phone sets this when a session starts, changes or ends.
- `GET /v1/focus/current` replies `{ session: FocusSession | null }` for the calling student. The browser extension polls it.
- `GET /v1/leaderboard?group=<group>&date=<YYYY-MM-DD>` replies `Leaderboard`. Rows are ranked by rating (nulls last, then minutes worked). `formulasPending` is false now that the formulas are final. Students below `MIN_RANKED_T0` minutes of T̂ in the day have `qualifies: false` and no rating. See "Scoring" below.
- `POST /v1/difficulty` body `{ assignment: { id, title, course, instructions?, resources? } }` replies `DifficultyEstimate`: `{ assignmentId, difficulty, complexity, volume, minutes, reason, fallback }`. The model rates complexity C (mental demand from the task's verbs and instructions) and volume V (workload size in subject units, such as words or pages, or problems and sub-parts), each a whole number from 1 to 10. The gateway computes `difficulty` D = 0.6·C + 0.4·V, rounded to one decimal, and `minutes` = round(5·D^1.4), so D = 2 is about 13 minutes, D = 5 about 48 and D = 8 about 92. Cached by assignment ID; a rating cached before C and V existed has no `complexity` or `volume` and is served as it was. If the model is unavailable, C = 5, V = 5, D = 5, `minutes` is 48 and `fallback` is true (not cached).
- `POST /v1/plan/event` body `{ text: string, date: string, now: string }` replies `PlanEventReply`. The model's output is validated against the `PlanEvent` union; anything invalid becomes `{ event: null, explanation }`.

## Session fields

A posted `SessionSummary` carries these, all numbers:

- `difficulty`: D, a decimal from 1 to 10.
- `t0`: T̂, the minutes the student predicted for the session, whole. Null from older app versions.
- `focusedMinutes`: T_task, minutes spent on the task. Null from older app versions.
- `wastedMinutes`: T_distracted, minutes lost to distraction. Null from older app versions.
- `unlockCount`: the number of unlocks.

The gateway derives T_leaderboard = `focusedMinutes` + `wastedMinutes` + 2·`unlockCount`.

## Scoring

For each session with `t0`, `focusedMinutes` and `wastedMinutes` all present (and T̂ above 0):

    scale_focus = max(0.4, 1 − 0.1·unlockCount)
    score = T̂ · (1 + 0.25·D/D_avg) · scale_focus · clamp[0.5, 1.5](2 − T_leaderboard/T̂)

D_avg is the student's average `difficulty` over every session the gateway has stored for them, on any day and in any group.

    rating = round(1000 · Σ score / Σ T̂)    over the student's scorable sessions that day in the group
    focusPercent = 100 · Σ T_task / Σ (T_task + T_distracted)

A session with a null `t0`, `focusedMinutes` or `wastedMinutes` contributes no score and no T̂. If none of a student's sessions that day can be scored, `rating` is null. `focusPercent` is null when the focused and wasted minutes are both zero. A session that hits T̂ exactly at the student's average difficulty scores 1.25·T̂, so a day like that rates 1250. The weights and exponents are constants in `server/gateway/focus.mjs` and `focus-ai.mjs`.

Storage for the prototype is a JSON file (path from `TALON_FOCUS_DATA`, default `./focus-data.json`) so it runs the same under Bun and Node. The group for the mock is `mock`.
