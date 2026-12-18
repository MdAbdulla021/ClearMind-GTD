# ClearMind GTD

An open-source, dark-mode **Getting Things Done (GTD)** action management workspace built on David Allen's methodology, featuring voice capture, multi-user Google Sign-In with isolated per-user Firebase workspaces, and offline-capable Progressive Web App (PWA) install support.

## Features

- **Core GTD Workflow:** Five primary views (`Today`, `Inbox`, `Next`, `Projects`, `More`) plus `Waiting For`, `Someday / Maybe`, `43-Folder Tickler`, `Reference A–Z`, `Checklists`, `Six Horizons`, `Guided Weekly Review`, and the `Natural Planning Model`.
- **Voice Notes & Dictation:** Record audio notes and live speech transcripts in Quick Capture, Clarify, and GTD items. Recorded audio blobs stay local per account in IndexedDB (`clearmind_voice_db`), while transcripts and item metadata sync to Cloud Firestore.
- **Multi-User Google Sign-In & Per-User Isolation:** Any user with a verified Google account can sign in and get an isolated Firestore workspace at `/users/{uid}/gtd/state`, protected by `firestore.rules`.
- **Offline-Capable Resilience:** Changes persist locally so you can keep capturing and organizing even if offline or if cloud sync pauses, with automatic/manual retry once connected.
- **Installable PWA & App Lock:** Install ClearMind GTD on desktop (Windows/macOS/Linux) or Android via your browser, with an optional per-user SHA-256 PIN lock.

## Using the Hosted App

1. Open the live app in your browser:
   - Google AI Studio hosted app: `https://clearmind-gtd.ai.studio/`
   - Cloud Run URL: `https://clearmind-gtd-368127210649.asia-southeast1.run.app/`
2. Sign in with any verified Google account.
3. *(Optional)* Use your browser's **Install ClearMind GTD** / **Add to Home screen** option to run it like a native desktop or mobile app.

## Self-Hosting & Local Development

### Prerequisites

- Node.js 20+ and npm
- A Firebase project with **Authentication (Google provider)** and **Cloud Firestore** enabled

### 1. Clone & Install

```bash
git clone https://github.com/MdAbdulla021/ClearMind-GTD.git
cd ClearMind-GTD
npm install
```

### 2. Configure Firebase

Copy `.env.example` to `.env` and fill in your own Firebase web app credentials (which override `firebase-applet-config.json`):

```bash
cp .env.example .env
```

Set the `VITE_FIREBASE_*` environment variables in `.env` (or update `firebase-applet-config.json` directly for your own project):

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_DATABASE_ID` (use `"(default)"` for the standard Firestore database, or your named database ID)

### 3. Configure Firebase Auth & Security Rules

In the Firebase Console for your project:

1. **Authentication → Sign-in method:** Enable the **Google** provider.
2. **Authentication → Settings → Authorized domains:** Add every domain where you will host the app (keep `localhost` for local development).
3. **Firestore Database → Rules:** Publish the rules from [`firestore.rules`](./firestore.rules) to your target Firestore database.

### 4. Run Locally, Test & Build

```bash
# Start local development server on http://localhost:3000
npm run dev

# Type-check with TypeScript
npm run lint

# Lint Firestore security rules
npx eslint firestore.rules

# Run unit tests
npx tsx --test src/utils/*.test.ts

# Production build (outputs to dist/)
npm run build
```

## License

This project is open source under the [MIT License](./LICENSE).
