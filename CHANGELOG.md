# Changelog

Each release of Talon gets a section here, newest first. Versions follow [semver](https://semver.org). `0.x` releases are the prototype built before ForgeHacks; the event build starts at `1.0.0`. Add entries under Unreleased as you go, and see [Releases](README.md#releases) for how to cut one.

## [Unreleased]

## [0.2.0] - 2026-12-16

### Added

- Blackbaud assignment progress on the mobile assignment screen, saved only if nobody changed it since the screen loaded.
- Work summary on mobile Home: due this week, and submitted or returned.
- Remove a study block from the mobile schedule.
- Saved chat history on mobile: past chats, new chat, reopen and delete. Signing out clears it.
- Release versions for mobile: Settings shows the version, every over-the-air update is a tagged release, and its update group goes in the GitHub release.

## [0.1.0] - 2026-12-16

The first prototype release, for the December 16 test run.

### Added

- Mobile app (Expo, iOS, Android and web) with Home, Classroom, Plan and Chat tabs.
- Blackbaud sign-in on mobile through the hosted gateway on Fly.io, with the team code built in.
- Google Classroom assignments and announcements read directly from the Merlin adapter.
- Study helper chat that reads your classes through tools and draws its answers as cards, steps, tables and diagrams.
- Over-the-air mobile updates on the `production` channel, and a retry when a refresh fails while the app is in the background.
- Web client built on Alula components: Home, Classroom with filters, course pages and assignment details, and a weekly planner with a block editor and conflict checks.
- Intelligence analysis, editable study plans and opt-in Smart Chat on web and desktop, with consent per source. The web chat remembers class context, can change assignments and draws widgets.
- Desktop app: a Tauri 2 shell around the web client, with plan storage in Calamus and direct connections to local adapters.
- Intelligence service with authentication, isolated LMSpec reads and pluggable model providers.
- LMSpec descriptors built with Buf from the LMSpec submodule, and per-request LMSpec credentials on every client.
- Bazel builds with Bun, CI for web, mobile, server, browser and desktop tests, and tag-triggered GitHub releases.
- Focus sessions on mobile: start from the Now card, pause for real breaks (2 per session, up to 30 minutes each), and tap Take 5, 10 or 15 for honor-system unlocks, capped at 30 minutes a day. A locked or switched-off phone counts as focused.
- Daily leaderboard on a Board tab. Each session is scored from its predicted time, difficulty against your own average, unlocks and pace, and a day's rating is 1000 times total score over total predicted time.
- AI difficulty ratings from complexity and volume (D = 0.6C + 0.4V), predicted minutes from 5·D^1.4 blended with each student's own fitted curve, and calibration toward real times once 3 students finish an assignment.
- Day planner that works from 3 pm, splits assignments into 2 to 4 parts, turns requests like "going to dinner" into schedule changes, and learns which hours you focus best to put your hardest work there. A best-focus-hours chart on the Board tab shows it.
- Tutor chat that knows the assignment's unit, its materials, your released grade, the teacher's feedback and your last handed-in work, on mobile and web, and gives hints instead of answers on graded work. Blackbaud assignments are matched to their unit with one cached AI call per class.
- Chrome extension that blocks distracting sites during a session and reports laptop unlocks to it.
- In-app survey for the test run, and a script that summarizes the answers.
- Server checks that refuse implausible sessions, and leaderboard storage on a Fly volume.

[Unreleased]: https://github.com/hawk-2/TalonLMS/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.2.0
[0.1.0]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.1.0
