<div align="center">

<a href="https://clearmind-gtd.ai.studio/">
  <img src="./docs/screenshots/hero-banner.png" alt="ClearMind GTD — Capture by voice. Clarify fast. Act with calm." width="100%" />
</a>

<h1>ClearMind GTD</h1>

<p>
  <strong>An open-source, OLED dark-mode Getting Things Done (GTD) workspace built on David Allen’s methodology — with built-in voice capture, isolated Google account sync, and offline PWA support.</strong>
</p>

<p>
  <a href="https://clearmind-gtd.ai.studio/">
    <img src="https://img.shields.io/badge/Live_App-clearmind--gtd.ai.studio-38BDF8?style=flat-square&logo=googlechrome&logoColor=000000" alt="Live App" />
  </a>
  <a href="https://github.com/MdAbdulla021/ClearMind-GTD/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/MdAbdulla021/ClearMind-GTD/ci.yml?branch=main&style=flat-square&label=CI" alt="CI Status" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-34D399?style=flat-square" alt="MIT License" />
  </a>
  <a href="https://github.com/MdAbdulla021/ClearMind-GTD/stargazers">
    <img src="https://img.shields.io/github/stars/MdAbdulla021/ClearMind-GTD?style=flat-square&color=FBBF24" alt="GitHub Stars" />
  </a>
  <img src="https://img.shields.io/badge/React-19-0D0D0D?style=flat-square&logo=react&logoColor=38BDF8" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-0D0D0D?style=flat-square&logo=typescript&logoColor=38BDF8" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PWA-Offline_Ready-0D0D0D?style=flat-square&logo=pwa&logoColor=34D399" alt="Offline PWA" />
</p>

<p>
  <a href="https://clearmind-gtd.ai.studio/">Launch App</a> •
  <a href="#product-tour">Screenshots</a> •
  <a href="#the-gtd-workflow">GTD Workflow</a> •
  <a href="#quick-start">Quick Start & Self-Hosting</a> •
  <a href="./CONTRIBUTING.md">Contributing</a>
</p>

</div>

---

## Why ClearMind GTD?

Most task apps drown you in endless nested folders, gamified streaks, and subscriptions. **ClearMind GTD** stays quiet, fast, and faithful to David Allen’s **five-stage GTD method** so your mind stays empty enough to think clearly:

- **Capture in 2 seconds by typing or voice:** Press `V` (or tap the Voice Capture button) to record an audio memo with live speech-to-text transcription and an interactive scrubbing player.
- **Process to Inbox Zero:** Step through unprocessed items in the guided **Clarify Wizard** (Trash, Reference, Someday/Maybe, **2-Minute Rule**, Delegate/Waiting For, Multi-Step Project, or Next Action).
- **Decide in the Moment:** The **Today** dashboard pairs your calendar’s **Hard Landscape** with a **Four-Criteria Filter** (`@Context`, Time Available, Energy Level, and Priority).
- **Built for Privacy & Multi-User Isolation:** Sign in with any verified Google account — Firestore rules lock `/users/{uid}/gtd/state` to your account alone, while audio blobs stay strictly on your device in IndexedDB (`clearmind_voice_db`).
- **Offline-First & Installable PWA:** Install directly on Android, Windows, macOS, or Linux. Keep working offline or if cloud sync pauses, backed by local cache and a one-tap retry banner.

---

## Product Tour

### Today Focus & Four-Criteria Engine
Hard calendar commitments stay cleanly separated from prioritized Next Actions filtered by `@Context`, available time, and current energy.

![ClearMind GTD Today View](./docs/screenshots/desktop-today.png)

### Voice Capture & Live Dictation
Record spoken thoughts on the move with live audio metering, real-time speech transcription (with Android segment deduplication), inline playback, and optional context notes.

![ClearMind GTD Voice Capture Modal](./docs/screenshots/voice-capture.png)

### Projects & Natural Planning Model
Track multi-step outcomes, flag stalled projects missing a next physical step, capture project voice notes, and expand the 5-step Natural Planning Model.

![ClearMind GTD Projects View](./docs/screenshots/desktop-projects.png)

### Mobile PWA & Private Account Gate

<table>
  <tr>
    <td width="40%" align="center">
      <strong>Mobile PWA &amp; Back History</strong><br />
      Hardware back button navigates modals and views cleanly instead of exiting.<br /><br />
      <img src="./docs/screenshots/mobile-today.png" alt="ClearMind GTD Mobile View" width="280" />
    </td>
    <td width="60%" align="center">
      <strong>Isolated Google Sign-In Gate</strong><br />
      Any verified Google account gets an isolated cloud workspace &amp; install guide.<br /><br />
      <img src="./docs/screenshots/sign-in.png" alt="ClearMind GTD Sign-In Gate" width="100%" />
    </td>
  </tr>
</table>

---

## The GTD Workflow

```mermaid
flowchart LR
  A["1. Capture<br/>Quick Text · Voice · Mind Sweep"] --> B["2. Clarify<br/>Actionable? · 2-Minute Rule"]
  B -->|No| C["Trash / Reference A–Z / Someday"]
  B -->|Delegate| D["Waiting For"]
  B -->|Multi-step| E["Projects + Natural Plan"]
  B -->|Single step| F["Next Actions (@Context) / Tickler"]
  C & D & E & F --> G["4. Reflect<br/>Guided Weekly Review & Six Horizons"]
  G --> H["5. Engage<br/>Today Focus & Hard Landscape"]
```

---

## Feature Matrix & Shortcuts

| Area | Capabilities |
| --- | --- |
| **Core Views** | `Today` (Hard Landscape + 4-Criteria Filter), `Inbox` (Mind-Sweep Helper + Clarify Wizard), `Next` (Context/Time/Energy queues), `Projects` (Outcome tracking + Natural Planning Model), `More` hub |
| **GTD Horizons & Tools** | `Waiting For`, `Someday / Maybe`, `43-Folder Tickler` (auto-surfaces due items to Inbox), `Reference A–Z`, reusable `Checklists`, `Six Horizons` (10k–50k ft), guided `Weekly Review` |
| **Voice Notes** | Quick Capture audio memos, live dictation (`Web Speech API`), Android cumulative transcript deduplication, local per-UID `IndexedDB` audio storage, one-click orphan cleanup in Settings |
| **Google Calendar & Tasks** | Two-way **Hard Landscape** event sync (`Today` + `Process` + optional `Tickler` reminders), **Google Tasks → Inbox** capture funnel (`My Tasks`), and two-way **Next Actions** sync (`ClearMind Next Actions` list) |
| **Sync, Offline & Lock** | Multi-user Cloud Firestore sync, non-blocking offline local fallback, JSON import/export, optional per-user `SHA-256` UI Privacy PIN lock |
| **Keyboard Shortcuts** | <kbd>N</kbd> Quick Capture · <kbd>V</kbd> Voice Capture · <kbd>P</kbd> Process Inbox |

---

## Quick Start

### Option 1: Use the Hosted App & Install as PWA (10 seconds)

1. Open **[`clearmind-gtd.ai.studio`](https://clearmind-gtd.ai.studio/)** *(or the Cloud Run mirror `https://clearmind-gtd-368127210649.asia-southeast1.run.app/`)*.
2. Click **Sign in with Google** using any verified Google account.
3. Click **Install App (PWA)** in the sidebar (or Chrome/Edge **Install** / Android **Add to Home screen**) to run ClearMind offline like a native app.

### Option 2: Clone & Run Locally

```bash
git clone https://github.com/MdAbdulla021/ClearMind-GTD.git
cd ClearMind-GTD
npm install
npm run dev
```

Open `http://localhost:3000`. The repository builds out of the box using the included Firebase client config and multi-user Firestore rules.

### Option 3: Self-Host on Your Own Firebase Backend

1. Update [`firebase-applet-config.json`](./firebase-applet-config.json) with your own Firebase Web App credentials:
   ```json
   {
     "projectId": "your-firebase-project-id",
     "appId": "1:...:web:...",
     "apiKey": "your-firebase-web-api-key",
     "authDomain": "your-firebase-project-id.firebaseapp.com",
     "firestoreDatabaseId": "(default)",
     "storageBucket": "your-firebase-project-id.firebasestorage.app",
     "messagingSenderId": "your-messaging-sender-id"
   }
   ```
   *(Set `"firestoreDatabaseId"` to `"(default)"` or your named Firestore database ID.)*
2. In your **Firebase Console**:
   - **Authentication → Sign-in method:** Enable **Google**.
   - **Authentication → Settings → Authorized domains:** Add your deployment domain and `localhost`.
   - **Firestore Database → Rules:** Publish [`firestore.rules`](./firestore.rules) to your database.
   - *(Optional for Google Calendar & Tasks sync)* In **Google Cloud Console** for the same project, enable **Google Calendar API** and **Google Tasks API**, and include the `calendar.events` and `tasks` scopes on your OAuth consent screen.
3. Build static assets to `dist/`:
   ```bash
   npm run build
   ```

---

## Security & Verification

ClearMind GTD enforces schema-strict rules documented in [`security_spec.md`](./security_spec.md):
- Rejects unauthenticated access, unverified emails, cross-UID reads/writes, unexpected shadow keys, client-forged timestamps, and oversized documents.
- Keeps private audio recordings strictly local inside per-user IndexedDB stores.

Run all automated checks locally:

```bash
npm run lint         # TypeScript strict type-check (tsc --noEmit)
npm run lint:rules   # Firebase Security Rules static analysis
npm test             # Pure unit test suites (gtdLogic, firestoreSync, googleSync, voiceLogic, navHistory, privacyLock)
npm run build        # Production Vite + Workbox PWA build
```

---

## Contributing & Community

Contributions, bug reports, and GTD workflow improvements are warmly welcomed!

- Read [`CONTRIBUTING.md`](./CONTRIBUTING.md) before opening a pull request
- Report bugs or propose GTD enhancements via [GitHub Issues](https://github.com/MdAbdulla021/ClearMind-GTD/issues)
- Review our [`SECURITY.md`](./SECURITY.md) policy and [`CHANGELOG.md`](./CHANGELOG.md)

<div align="center">
  <br />
  <p>If <strong>ClearMind GTD</strong> helps clear your mind, consider giving this repo a ⭐ on GitHub!</p>
  <p><sub>Released under the <a href="./LICENSE">MIT License</a> · Built with React 19, TypeScript, Tailwind CSS v4, Firebase &amp; Vite PWA</sub></p>
</div>
