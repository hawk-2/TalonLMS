# Focus API (prototype)

All routes are on the gateway. Every request sends the existing team credential, `Authorization: Bearer <team code>`, plus `X-Talon-Student: <install id>`, a random ID each phone makes on first launch. Types are in `mobile/src/data/focus-types.ts`. Bodies and replies are JSON. Errors reply `{ "error": "<message>" }` with a 4xx or 5xx status.

- `PUT /v1/focus/profile` body `{ displayName: string }` replies 204. Saves or replaces the calling student's display name independently of any session post, so the leaderboard and later sessions use it immediately. 1 to 40 characters after trimming.
- `POST /v1/focus/sessions` body `{ summary: SessionSummary, displayName: string, group: string }` replies 204. Posting the same `summary.id` again replaces it. The name on a leaderboard row is the student's latest saved profile name, or the latest post's name for older data.
- `PUT /v1/focus/current` body `{ session: FocusSession | null }` replies 204. The phone sets this when a session starts, changes or ends. A PUT for the session id already stored keeps that session's `extensionUnlocks`, since the phone doesn't send them; a different id starts with none.
- `GET /v1/focus/current` replies `{ session: FocusSession | null }` for the calling student. The browser extension polls it. A session carries `extensionUnlocks`, `{ id, minutes, startedAt }[]`, empty until the laptop adds some.
- `POST /v1/focus/current/unlocks` body `{ sessionId: string, id: string, minutes: number, startedAt: number }` replies 204. The laptop reports an unlock it granted: `minutes` is a whole number from 1 to 60 and `startedAt` is a millisecond timestamp. It appends `{ id, minutes, startedAt }` to the student's current session's `extensionUnlocks`. Sending the same `id` again changes nothing (still 204). A session keeps at most 50; a 51st new id is a 400. 404 when the student has no current session, 409 when `sessionId` isn't the current session's id. Same auth and rate limit as the other focus writes.
- `GET /v1/leaderboard?group=<group>&date=<YYYY-MM-DD>` replies `Leaderboard`. Rows are ranked by rating (nulls last, then minutes worked). `formulasPending` is false now that the formulas are final. Students below `MIN_RANKED_T0` minutes of T̂ in the day have `qualifies: false` and no rating. See "Scoring" below.
- `POST /v1/difficulty` body `{ assignment: { id, title, course, instructions?, resources? } }` replies `DifficultyEstimate`: `{ assignmentId, difficulty, complexity, volume, minutes, reason, fallback, version }`. The model rates complexity C (mental demand from the task's verbs and instructions) and volume V (workload size in subject units, such as words or pages, or problems and sub-parts), each a whole number from 1 to 10. The gateway computes `difficulty` D = 0.6·C + 0.4·V, rounded to one decimal, and `minutes` = round(5·D^1.4), so D = 2 is about 13 minutes, D = 5 about 48 and D = 8 about 92. Ratings use `version: 2` and are cached by assignment ID. Older cached ratings are requested again once; fallback ratings are not cached. With fewer than 60 characters of instructions, complexity and volume are at least 4 unless the title or text indicates a small errand. If the model is unavailable, C = 5, V = 5, D = 5, `minutes` is 48 and `fallback` is true (not cached).

  Calibration: once at least 3 different students have a session with `endReason` `submitted` on the assignment ID, the reply's D moves toward what they actually took, with no extra model call. For each such student T is their total `focusedMinutes` on that assignment (all their sessions on it; students whose sessions have no `focusedMinutes` are left out). Their implied D = clamp((T/5)^(1/1.4), 1, 10). With m students, D = (3·D_ai + m·median(implied D)) / (3 + m), rounded to one decimal, and `minutes` is recomputed from it. The reply then also has `calibrated: true` and `students: m`. The cached model rating is stored unchanged and the calibration is redone on each request, so the numbers follow new sessions. Fallback ratings are never calibrated.
- `POST /v1/plan/event` body `{ text: string, date: string, now: string }` replies `PlanEventReply`. The model's output is validated against the `PlanEvent` union; anything invalid becomes `{ event: null, explanation }`.
- `POST /v1/survey` body `{ cycle, displayName, answers }` replies 204. The in-app survey for the mock competition. Same auth and per-student write rate limit as the other focus writes. `cycle` is the mock day being reviewed, `YYYY-MM-DD`. `displayName` is 1 to 40 characters. `answers` has exactly these keys:
  - `sessions`: `"0"`, `"1"`, `"2-3"` or `"4+"`.
  - `estimate`: `"much-shorter"`, `"bit-short"`, `"about-right"`, `"bit-long"` or `"much-longer"`.
  - `honesty`: `"always"`, `"mostly"`, `"sometimes"` or `"rarely"`.
  - `push`: a whole number from 1 to 5.
  - `fair`, `timing`, `confusing`, `change`: strings of up to 1000 characters, empty allowed. Control characters are replaced by spaces.

  Anything else is a 400: a missing or extra key, a wrong type, a value outside the lists, a text over its limit, or a body that isn't one object. A student has one response per cycle, and posting again replaces it. A cycle holds at most 500 responses; a 501st student gets a 400, while a student already in the cycle can still replace theirs.

  No route reads responses back. The team code ships in the app, so a read route would let anyone with the app see them. Read them from the data file instead (see "Reading survey results").

## Reading survey results

The survey is stored under a top-level `surveys` map in the same JSON file as the focus data, keyed by cycle and then by student. Copy the file off the machine and summarize it:

    fly ssh console -a talon-hawk2 -C "cat /data/talon/focus-data.json" > /tmp/focus.json && node tools/survey-results.mjs /tmp/focus.json 2026-12-16

Leave the cycle off to print every cycle. The tool only reads the file. For each cycle it prints the response count, a tally for each choice question, the average `push`, and the free-text answers grouped by question with each person's display name. The `honesty` question is printed only as a tally and never next to a name, since testers are told it's anonymous. The raw file does link `honesty` to a student ID, so keep the copy private and delete it when you're done.

## Session fields

A posted `SessionSummary` carries these, all numbers:

- `difficulty`: D, a decimal from 1 to 10.
- `t0`: T̂, the minutes the student predicted for the session, whole. Null from older app versions.
- `focusedMinutes`: T_task, minutes spent on the task. Null from older app versions.
- `wastedMinutes`: T_distracted, minutes lost to distraction. Null from older app versions.
- `unlockCount`: the number of unlocks.

`POST /v1/focus/sessions` refuses a summary that couldn't have happened, with a 400 and a short `error`:

- `endedAt` is more than 5 minutes after the gateway's clock.
- `endedAt − startedAt` is over 8 hours.
- `focusedMinutes + wastedMinutes` is more than the session's clock minutes plus 2.
- `t0` is above 2 × 5·D^1.4, or below 0.25 × 5·D^1.4 / 4. The extra divisor lets a session cover one part of an assignment.
- The student's sessions on that `date` (any group, this one included, a repost counted once) add up to more than 16 hours of clock time.

Summaries with a null `t0`, `focusedMinutes` or `wastedMinutes` skip the checks that need them.

The gateway derives T_leaderboard = `focusedMinutes` + `wastedMinutes` + 2·`unlockCount`.

## Scoring

For each session with `t0`, `focusedMinutes` and `wastedMinutes` all present (and T̂ above 0):

    scale_focus = max(0.4, 1 − 0.1·unlockCount)
    score = T̂ · (1 + 0.25·D/D_avg) · scale_focus · clamp[0.5, 1.5](2 − T_leaderboard/T̂)

D_avg is the student's average `difficulty` over every session the gateway has stored for them, on any day and in any group.

    rating = round(1000 · Σ score / Σ T̂)    over the student's scorable sessions that day in the group
    focusPercent = 100 · Σ T_task / Σ (T_task + T_distracted)

A session with a null `t0`, `focusedMinutes` or `wastedMinutes` contributes no score and no T̂. If none of a student's sessions that day can be scored, `rating` is null. `focusPercent` is null when the focused and wasted minutes are both zero. A session that hits T̂ exactly at the student's average difficulty scores 1.25·T̂, so a day like that rates 1250. The weights and exponents are constants in `server/gateway/focus.mjs` and `focus-ai.mjs`.

Storage for the prototype is a JSON file (store `version` 2; a version 1 file loads as it is, with no surveys, and is saved as version 2 on the next write; path from `TALON_FOCUS_DATA`, default `./focus-data.json`) so it runs the same under Bun and Node. The group for the mock is `mock`.
