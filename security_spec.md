# Security Specification & Payload-First TDD (`ClearMind GTD`)

## 1. Data Invariants
1. **Single-Owner Isolation**: Only an authenticated Google user whose token has `email_verified == true` and `email == "mmohamedabdulla2005@gmail.com"` can read, create, update, or delete `/users/{userId}/gtd/state`, and `userId` must match `request.auth.uid`.
2. **No Shadow Fields**: Both `create` and `update` reject any unexpected keys beyond the 16 schema fields in `GtdWorkspaceState`.
3. **Immutable Ownership & Creation Time**: `ownerId`, `ownerEmail`, and `createdAt` cannot be modified after creation.
4. **Server Temporal Integrity**: `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
5. **Bounded Payload & Type Safety**: Every array (`inbox`, `nextActions`, `projects`, `calendar`, `waitingFor`, `someday`, `tickler`, `reference`, `checklists`) and nested field (`horizons`, `weeklyReview`) enforces type and max-size constraints.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read**: `get(/users/{uid}/gtd/state)` with `request.auth == null`.
2. **Wrong Email User**: Authenticated user with `email: "attacker@gmail.com"` and `email_verified: true` attempts `get` or `set`.
3. **Unverified Spoofed Email**: Authenticated user with `email: "mmohamedabdulla2005@gmail.com"` and `email_verified: false`.
4. **Cross-UID Path Write**: Allowed email user with `uid: "uidA"` attempts write to `/users/uidB/gtd/state`.
5. **Path ID Poisoning**: Document path `/users/{>128-char-or-invalid-char}/gtd/state`.
6. **Collection List Scraping**: Attempt `list` on `/users/{uid}/gtd`.
7. **Shadow / Ghost Field Injection**: Valid payload plus `isAdmin: true` or `role: "superuser"`.
8. **Owner Spoofing**: Valid path `/users/{uid}/gtd/state` with `ownerId: "other-uid"` or `ownerEmail: "other@gmail.com"`.
9. **Client Timestamp Forgery**: `createdAt` or `updatedAt` set to a client-supplied date instead of `request.time`.
10. **Immutable Field Mutation**: `update` changing `createdAt` or `ownerId`.
11. **Type Poisoning**: `inbox` passed as a string `"not-a-list"` or `inbox: ["string-instead-of-map"]`.
12. **Resource Exhaustion**: `horizons.vision40k` string exceeding 20,000 characters or `inbox` exceeding 2,000 items.
