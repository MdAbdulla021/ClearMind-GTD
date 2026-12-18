# Changelog

All notable changes to **ClearMind GTD** are documented in this file.

## [1.1.0] - 2026-12-18

### Added
- **Google Calendar Two-Way Hard Landscape Sync:** Pull today's and upcoming events into `Today`, push new scheduled commitments from `Today` and `ProcessWizard`, preserve Google Meet/event links, and optionally add all-day reminders when filing items in the `43-Folder Tickler`
- **Google Tasks Capture & Next Actions Sync:** Pull open tasks from a chosen Google Task list (default `My Tasks`) straight into ClearMind `Inbox`, and run two-way completion/item sync between ClearMind `Next Actions` and a dedicated `ClearMind Next Actions` Google Task list
- **Google Integration Settings & Diagnostics:** Per-account configuration in `Settings` (calendar selector, lookahead window, capture list selector, source completion toggle, and Google Cloud API setup links) backed by pure unit-tested sync helpers (`googleSync.ts` / `googleSync.test.ts`)

## [1.0.0] - 2026-12-18

### Added
- Full open-source release under the MIT [`LICENSE`](./LICENSE) with comprehensive [`README.md`](./README.md), [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md), and [`SECURITY.md`](./SECURITY.md)
- GitHub Actions CI workflow (`.github/workflows/ci.yml`), issue forms, pull request template, and OpenGraph social metadata
- Built-in voice note capture, playback controls, live audio level meter, live speech transcription, and Android cumulative speech-segment deduplication (`voiceLogic` & per-user IndexedDB `clearmind_voice_db`)
- Mobile PWA back-button navigation stack (`navHistory`) so Android hardware back steps through modals and views instead of exiting the app
- Non-blocking cloud sync fallback (`syncError` + `Retry` banner) and `Sign Out & Switch Account` recovery option in `ErrorBoundary`

### Changed
- Opened authentication and Firestore Security Rules (`firestore.rules`) to any verified Google account with strict per-user `/users/{uid}/gtd/state` isolation and case-insensitive `ownerEmail` verification
- Switched Firebase client loading directly to [`firebase-applet-config.json`](./firebase-applet-config.json) for seamless Google AI Studio publishing and local builds
- Updated clear guidance messages when running on unauthorized Firebase Auth domains (`auth/unauthorized-domain`)
- Refreshed brand app icons across favicon, Apple Touch Icon, SVG, and PWA maskable icons
