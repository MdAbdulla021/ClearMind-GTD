# Security Policy

## Workspace & Data Architecture

ClearMind GTD enforces multi-user isolation at both the authentication layer and database layer:

1. **Per-User Firestore Isolation (`firestore.rules`):**
   - Only authenticated Google accounts with `email_verified == true` and a non-empty `email` can read, create, update, or delete `/users/{userId}/gtd/state`, and `userId` must match `request.auth.uid`.
   - Unexpected fields, owner spoofing (`ownerId` / `ownerEmail`), client-forged timestamps (`request.time`), and oversized payloads are rejected by schema rules documented in [`security_spec.md`](./security_spec.md).
2. **Local Voice Storage (`IndexedDB`):**
   - Recorded voice audio blobs stay local per account in IndexedDB (`clearmind_voice_db`); only metadata and transcripts sync to Cloud Firestore.
3. **Optional Privacy Lock (`src/utils/privacyLock.ts`):**
   - The app-level PIN/passphrase lock uses `SHA-256` verification to guard UI access on a shared browser session; it is a UI session lock rather than end-to-end database encryption.

## Reporting a Vulnerability

If you discover a security vulnerability, **please do not disclose it in a public GitHub issue**.

Instead:
- Open a **private security advisory** under the repository's **Security → Advisories → Report a vulnerability** tab on GitHub (`https://github.com/MdAbdulla021/ClearMind-GTD/security/advisories`).
- Include clear reproduction steps, affected files or Firestore rules, and potential impact.

We will acknowledge reports promptly and release fixes as quickly as possible.
