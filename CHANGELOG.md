# Changelog

All notable changes to **ClearMind GTD** are documented in this file.

## [1.2.0] - 2026-12-18

### Fixed
- **Mobile Google Auth `DB_TIMEOUT` Fix:** Switched Firebase Auth persistence order (`browserLocalPersistence` before `indexedDBLocalPersistence`) in `firebase.ts`, added automatic `browserLocalPersistence` retry + mobile redirect fallback with return-state tracking (`authErrors.ts`, `googleApi.ts`, `App.tsx`), and surfaced clear Testing-mode OAuth consent guidance
- **Vite Development WebSocket Routing:** Attached Vite middleware WebSocket transport directly to the shared Express `http.Server` on port `3000` (`server.ts`), eliminating unreachable `:24678` WebSocket errors behind Cloud Run / HTTPS proxies
- **Live Demo Mode & OAuth Guardrails:** Stopped unauthenticated top-level Firestore `getDocFromServer` checks (`firebase.ts`) and eager `getRedirectResult` calls (`App.tsx`) during Guest Demo sessions, and added an inline confirmation modal before initiating Google OAuth from Demo Mode
- **AI Clarify Assist Reliability:** Fixed payload (`activeProjects`) and response unwrapping (`{ suggestion }`) between `ProcessWizard.tsx` and `/api/clarify`, added a `6.5s`/`8s` request timeout with clean offline/unconfigured fallback suggestions, and fixed a hook-order issue in `ProcessWizard.tsx`
- **Desktop Sidebar `GTD Tools` Navigation & Height:** Fixed direct routing to selected `GTD Tools` sections, added `Reference (A–Z)` and `Checklists` links, and tightened sidebar vertical spacing
- **Floating Mic Clearance & Modal Keyboard Polish:** Preserved the floating bottom-right Mic + Capture bar across desktop and mobile with clean scroll clearance (`pb-28`), aligned Hard Landscape actions away from bottom-right overlap, and added capture-phase `Escape` handling across overlays
- **Weekly Review Consistency & Copy/Visual Fixes:** Unified Weekly Review progress (`getEffectiveWeeklyReviewProgress`) across `TodayView`, `MoreView`, and `WeeklyReviewPanel`; omitted pre-login `0 / 0` metrics and duplicate titles in `ShareModal`; added iOS Safari steps in `PWAInstallButton`; removed the duplicate checkbox icon in `SettingsPanel`; fixed Projects Natural Planning Step 5 typo

### Changed & Added
- **GTD Capture, Clarify & Next Actions UX:** Made desktop Mind-Sweep triggers sit alongside a sticky Brain Dump editor; distinguished text dictation from audio clip recording; aligned all 8 GTD contexts in Today's quick-filter bar and Clarify `4×2` context grid; added physical-location filtering (`isPhysicalLocation`) for Maps links; deduplicated `@Errands` / `@Agendas` row triggers; added optional Place tagging in inline `New Action`; added an empty state for `Completed (0)` and wrapped mobile/tablet context & focus pills cleanly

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
