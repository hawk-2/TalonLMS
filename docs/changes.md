# Changes for team review

December 16, 2026. Everything that changed this week, plus what the new design ([design.md](design.md)) would change in the app. Read this alongside the design doc.

## 1. Shipped this week

All of this is on `main` and live: the gateway on Fly (`talon-hawk2`) and phones on runtime 1.0.0.

- **Focus and competition:** focus sessions (timer, pause, unlock allowance, laptop unlocks from the Chrome extension, auto-finish when the LMS shows a submission), the Board tab leaderboard, scoring from the formulas sheet, and best focus hours.
- **Planning:** the day planner (afternoon only, splitting an assignment into parts, removing study blocks) and the "Tell Talon about a change" box backed by `/v1/plan/event`.
- **Feedback:** the in-app next-day survey (`/v1/survey`), with results read by `tools/survey-results.mjs`.
- **Tutor chat:** unit and grade context, saved chat history, a widget markup fix and a cap of three model rounds per question (v0.2.2).
- **Blackbaud:** assignment progress you can edit, and the work summary on Home.
- **App behavior:** silent sign-in on reopen, a background connection check, quiet auto-refresh and a smaller bundle (v0.2.1).
- **Releases:** `vX.Y.Z` versions with tagged GitHub releases (v0.1.0 to v0.2.2), shown in Settings.
- **Web:** the mobile app's web build at talon-mock.vercel.app with popup Blackbaud sign-in. Real sign-in there is untested.

## 2. Built but not committed

On one laptop only. Each needs a decision.

- **Apple Calendar busy time** (mobile). The planner never schedules over calendar events, and a Calendar card in Settings asks for access. Events stay on the phone. Tests pass. It needs a new native build on every phone; older builds hide the card instead of crashing. Installed on one iPhone, but not tried there yet. The design keeps it. **Proposal: commit it.**
- **Longer chat answers and a decimals prompt** (server: `ai.mjs`, `blocks.mjs`). This fixes the 20-line poem coming back short and the 1.11 vs 1.9 mistake. Not deployed. The design removes chat. **Proposal: drop it.**
- **Model comparison script** (`server/tools/model-eval.mjs`). It scores cheap OpenRouter models on a set of test questions and has never been run. The daily report and difficulty ratings still need a model. **Proposal: keep it and point it at report-style prompts.**

## 3. What the new design changes in the app

### Removed

- **Chat on the phone:** `mobile/src/app/(tabs)/chat` (the tab, past chats, widgets).
- **Chat on the website:** `web/src/chat.ts`, `live-chat.ts`, `chat-widgets.ts`, `chat-diagram.ts`, `chat-history.ts`. This is the teammate's code, so his call.
- **Chat on the server:** `/api/ai/chat`, plus the tutor context and class tools behind it (`server/gateway/ai.mjs`, `class-tools.mjs`).
- **Study guides** were discussed but never built, so there's nothing to remove. Whether to build them is open question 1 in the design doc.

### Changed

- **Competition day:** the round runs from 3 pm (or first open) to 8 am, starting at 9 am on weekends. Today a day ends at local midnight. This touches the leaderboard, the survey cycle and session dates.
- **Planner hours:** the default end of day moves from 10:30 pm to midnight, with later times allowed and planning past midnight up to the end of the round. Today `plan-engine.ts` caps the day at 23:59.
- **Home:** the first open of a round shows yesterday's results and the daily report, then today's Now/Next.
- **Scoring:** a bonus of about 5% of the day's score for trying the report's suggestion.
- **Survey:** stays for mock testers, separate from the report.

### Added

- **Daily report.** The phone computes the numbers (focus minutes, estimate vs. actual, best hour, unlocks, sessions finished, whether yesterday's suggestion was tried). A new gateway route sends only those numbers to the model, which writes a win, the result of yesterday's experiment and one thing to try tonight. One call per student per day.
- **Suggestion tracking.** The suggestion is stored and checked against the next day's data. If it changes the schedule, a one-tap accept hands it to the planner.

### Kept as is

LMS sync, focus sessions, the planner engine, difficulty ratings, the change box, the leaderboard and formulas, the Chrome extension, assignment progress, the work summary, calendar busy time and the web build.

## 4. To decide together

1. Is approach 3 in the design doc (the AI runs the schedule and teaches through a daily report) the direction?
2. Is everyone OK removing chat on the phone, the web and the server?
3. Study guides: build them as practice sets the report suggests before a test, or drop them?
4. Weekday work before 3 pm: does it count for the round?
5. Section 2: commit the calendar work, drop the chat fix, keep the model script?
6. Who builds what during December 20 to 27, after the UI design on December 17.
