# Changelog

Each release of Talon gets a section here, newest first. Versions follow [semver](https://semver.org). `0.x` releases are the prototype built before ForgeHacks; the event build starts at `1.0.0`. Add entries under Unreleased as you go, and see [Releases](README.md#releases) for how to cut one.

## [Unreleased]

### Added

- The gateway can keep class snapshots and planner backups in Postgres, and the leaderboard in Redis.
- `tools/deploy-web.sh` builds the web app and deploys it.
- Tonight on the web and desktop: what to work on now, time estimates for each assignment, the focus timer with unlocks and pauses, and changes to the plan in your own words.
- Last night's report and the leaderboard on the web and desktop.
- Paste your phone's Install ID into Settings on the web, and both count as one student on the leaderboard.
- The web refreshes your classes every 5 minutes and keeps your study blocks after a reload.

### Changed

- The website is now the web app, built on Alula, instead of the phone app in a browser. Sign in again there. Travel times, the calendar and the survey are only in the phone app.
- The web and desktop apps look like the phone app: the sky, the city and the hawk at the top of every page, the same colors and fonts, and a timer that fills the window. There's one look now, so the Dark mode switch is gone.
- On the web and desktop, Tonight replaces Home, Classes replaces Classroom, and the leaderboard is called Flock. In a narrow window the pages move to a bar at the bottom.
- The leaderboard shows tonight's round only.

### Removed

- Smart Chat on the web and desktop.

### Fixed

- The web app builds from a folder whose path has a space in it.
- The desktop app opens Blackbaud sign-in in your browser and can be built as an installable app.

## [0.3.2] - 2026-12-18

### Added

- Travel time. Set your home, your school, the trip between them and when school ends each weekday (or "No school"). Talon plans no homework until you'd be home, adds trips to and from calendar events that have a location, and leaves at least 10 extra minutes on every trip. Locations stay on the phone.
- Talon refreshes by itself: when it opens, every 5 minutes while it's open, and when you come back to it.
- Announcements start collapsed. Tap one to read all of it.
- Leaving a half-finished survey asks first.

### Changed

- New app icon and opening animation. The icon needs a new install.
- The tab bar runs along the bottom edge. The Classes page has one filter button, and Settings groups have no boxes.
- Long assignment titles show in full on Tonight.

### Fixed

- Homework with few or no instructions no longer gets a 5-minute estimate. Every planned assignment takes at least 15 minutes, and old estimates are made again. This needs the server update.
- The iPhone sign-in page has no dark band behind the clock.
- A link that won't open says so.

## [0.3.1] - 2026-12-18

### Changed

- The city skyline has one water tower instead of one on every few roofs, and no antennas.

### Fixed

- The skyline fills wide browser windows without a gap on the right.
- Chat on the website gets class materials again.

## [0.3.0] - 2026-12-18

### Added

- The phone app has a new look on every page. The sky follows the time of day, your hawk climbs as you focus, and each finished session leaves a feather.
- Morning results: a replay of last night's work, your place in the flock, a short report and one thing to try tonight. Trying it adds 5% to that night's rating.
- Planner blocks can be dragged, resized and dropped in from a tray of unplanned work. Talon plans around the blocks you move.
- The planner can work around events in the phone's calendar. This needs a new install.
- Vibration on taps and drags. This needs a new install.
- The mobile app runs in a browser: Blackbaud sign-in opens in a popup through the sign-in proxy page, and a hosted copy can reach the service through its own address (`EXPO_PUBLIC_TALON_GATEWAY=same-origin`).

### Changed

- A competition night runs from 3 pm to 8 am the next day, and from 9 am on weekends.
- Longer answers from the study helper on the web, with tighter rules for numbers.

### Removed

- Chat on the phone. The website keeps it.

### Fixed

- The app no longer closes on older installs that lack the calendar part.

## [0.2.2] - 2026-12-16

### Fixed

- Chat widgets that the model wrote as tool-call markup (`<tool_call>assignments…`) now show as widgets instead of raw text, on mobile and web.

### Changed

- The study helper gets the open assignments across classes up front and stops when it repeats a lookup, so a question like "what am I missing?" takes one model round (about 1,900 tokens) instead of four (about 6,600). At most three rounds, plus one retry if the last answer is only a tool call.

## [0.2.1] - 2026-12-16

### Changed

- Mobile keeps you signed in: refreshes no longer race each other for the Blackbaud renewal, a renewed sign-in is saved before it's used, and a keychain that can't be read yet no longer wipes the saved sign-in.
- When Blackbaud refuses a renewal, mobile keeps your records on screen and signs in again in a hidden browser. Settings asks you to sign in only if that fails.
- Failed refreshes on mobile retry on their own (30 s, 1 min, 2 min, then every 5 min) instead of showing a card on Home and Classroom. Home shows one quiet line only when records are more than 6 hours old.
- The mobile connection check runs in the background and appears in Settings only when something fails. Settings drops the always-on diagnostics.
- Smaller mobile updates: icons and fonts are imported one by one, cutting the iOS JavaScript bundle from 5.8 MB to 3.1 MB and the fonts from 25 files to 4.

### Removed

- Unused mobile files: the old intelligence assistant and the gRPC transport.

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

[Unreleased]: https://github.com/hawk-2/TalonLMS/compare/v0.3.2...HEAD
[0.3.2]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.3.2
[0.3.1]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.3.1
[0.3.0]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.3.0
[0.2.2]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.2.2
[0.2.1]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.2.1
[0.2.0]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.2.0
[0.1.0]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.1.0
