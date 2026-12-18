# Contributing to ClearMind GTD

Thank you for helping make **ClearMind GTD** calmer, faster, and more reliable!

## Design Philosophy

ClearMind GTD strictly follows David Allen's five stages of **Getting Things Done** — *Capture → Clarify → Organize → Reflect → Engage* — in a calm, pure-black (`#000000`) dark-mode interface. Pull requests should reduce cognitive friction rather than adding unnecessary badges, themes, or clutter.

## Getting Started

1. **Fork & clone** the repository:
   ```bash
   git clone https://github.com/<your-username>/ClearMind-GTD.git
   cd ClearMind-GTD
   npm install
   ```
2. **Start the local dev server** (`http://localhost:3000`):
   ```bash
   npm run dev
   ```
   *(If you self-host against your own Firebase project, update `firebase-applet-config.json` and publish `firestore.rules` to your Firestore database. Do **not** add required `VITE_*` secret prompts to `.env.example` — Google AI Studio compatibility relies on `firebase-applet-config.json`.)*

## Architecture Overview

- `src/App.tsx` — Root workspace shell, Google Auth flow, keyboard shortcuts (`N` Capture, `V` Voice Capture, `P` Process Inbox), and mobile history stack integration
- `src/store/useGtdStore.ts` — Local-first React state + Cloud Firestore real-time subscription (`/users/{uid}/gtd/state`) and non-blocking sync fallback
- `src/utils/gtdLogic.ts` — Pure GTD domain logic (tickler surfacing, context/time/energy filtering, project clarity checks, import/export)
- `src/utils/firestoreSync.ts` — Verified user checks, payload sanitization, and sync status derivation
- `src/utils/voiceLogic.ts` & `src/utils/voiceStorage.ts` — Voice note formatting, mind-sweep splitting, Android speech deduplication, and per-user IndexedDB blob storage (`clearmind_voice_db`)
- `src/utils/navHistory.ts` — Mobile PWA hardware back-button history state transitions
- `src/utils/privacyLock.ts` — SHA-256 PIN/passphrase hashing and verification
- `firestore.rules` & `security_spec.md` — Per-user Firestore Security Rules and data invariants

## Quality Checks

Run every check locally before opening a pull request:

```bash
# TypeScript type check
npm run lint

# Firestore Security Rules lint
npm run lint:rules

# Unit tests across utils
npm test

# Production Vite + PWA bundle build
npm run build
```

## Pull Request Guidelines

- Keep PRs focused and small, with matching unit tests in `src/utils/*.test.ts` when changing pure logic.
- Never commit API keys, personal emails, or `.env` files.
- Ensure compatibility with both standalone `vite build` and Google AI Studio.
