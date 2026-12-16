# Changelog

Each release of Talon gets a section here, newest first. Versions follow [semver](https://semver.org). `0.x` releases are the prototype built before ForgeHacks; the event build starts at `1.0.0`. Add entries under Unreleased as you go, and see [Releases](README.md#releases) for how to cut one.

## [Unreleased]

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

[Unreleased]: https://github.com/hawk-2/TalonLMS/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/hawk-2/TalonLMS/releases/tag/v0.1.0
