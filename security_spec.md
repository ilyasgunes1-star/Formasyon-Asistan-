# Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants
1. **Single-Owner Account Lock**: Even though the client code is hosted on a public GitHub repository, only the verified account owner (`request.auth.token.email == 'ilyasgunes1@gmail.com'`, `request.auth.token.email_verified == true`, `request.auth.uid == userId`) may read or write `/users/{userId}` and `/users/{userId}/journal/{signalId}`.
2. **Master Gate (Parent Workspace Existence)**: A `JournalSignal` document under `/users/{userId}/journal/{signalId}` cannot be created, updated, or read unless its parent workspace `/users/{userId}` exists and `parent.data.ownerId == request.auth.uid`.
3. **Zero PII Exposure**: Neither `UserSettings` nor `JournalSignal` stores email, phone, or address fields; all reads are strictly owner-scoped.
4. **Strict Schema & Key Whitelisting**: Shadow/ghost keys (e.g., `role`, `isAdmin`, `isVerified`) are rejected on both `create` (`hasAll` + `hasOnly`) and `update` (`affectedKeys().hasOnly(...)` + `isValid[Entity](incoming())`).
5. **Immutable Identity & Creation Metadata**: `ownerId`, `createdAt`, `id`, `symbol`, `tf`, `dir`, `patName`, `candleName`, `entry`, `sl`, `tp1`, `tp2`, `createdAtMs` cannot be altered after creation.
6. **Temporal Integrity**: `createdAt == request.time` on create and `updatedAt == request.time` on both create and update.
7. **Terminal State Locking**: Once a `JournalSignal` reaches a terminal status (`TP2`, `SL`, or `CLOSED`), subsequent updates are strictly denied (only deletion is permitted).
8. **Path & Value Boundary Enforcement**: All path IDs match `^[a-zA-Z0-9_\-]+$` with length limits; every string and array enforces `.size()` limits (`favorites.size() <= 60`, `workerUrl.size() <= 256`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `auth = null` attempting `get /users/uid1` or `create /users/uid1`.
2. **Foreign Authenticated User**: `auth = { uid: 'stranger', email: 'attacker@gmail.com', email_verified: true }` attempting `get /users/stranger` or `/users/uid1`.
3. **Unverified Email Spoof**: `auth = { uid: 'ownerUid', email: 'ilyasgunes1@gmail.com', email_verified: false }` attempting `create /users/ownerUid`.
4. **Cross-UID Spoof**: `auth = { uid: 'ownerUid', email: 'ilyasgunes1@gmail.com', email_verified: true }` attempting `create /users/otherUid` with `ownerId: 'ownerUid'`.
5. **Shadow / Ghost Field Injection (UserSettings)**: Valid `UserSettings` payload plus `{ "isAdmin": true }` on create or update.
6. **Oversized Array Attack**: `UserSettings` with `favorites` containing 61 items (exceeds `<= 60` cap) or non-string first element `[123]`.
7. **Path ID Poisoning**: Creating `/users/ownerUid/journal/` with a 200-char or invalid-char ID (`"bad$id!..."`).
8. **Orphaned Journal Signal (Missing Parent)**: Creating `/users/ownerUid/journal/sig_1` when `/users/ownerUid` does not exist.
9. **Client Timestamp Forgery**: Creating or updating with a forged client timestamp (`createdAt: 2020-01-01T00:00:00Z`) instead of `request.time`.
10. **Immutable Field Tampering**: Updating an `OPEN` signal to change `entry`, `sl`, `ownerId`, or `createdAt`.
11. **Terminal State Mutation**: Attempting to update `status` or `lastPrice` on a signal whose existing status is already `'SL'`, `'TP2'`, or `'CLOSED'`.
12. **Value Poisoning on Whitelisted Update Key**: Updating `workerUrl` on `/users/ownerUid` with a 1000-character string or boolean `true`, or updating `lastPrice` on a signal to `-50` or `"hack"`.
