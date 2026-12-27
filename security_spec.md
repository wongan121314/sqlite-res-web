# Fieldbase Firestore Security Specification

## Phase 1: Collections & Relationships (Master Source of Truth)
1. `/users/{userId}` — Private PII profile (email, displayName, photoURL). Strictly owner-only (`request.auth.uid == userId`).
2. `/sharedLibraries/{libraryId}` — Master library document owned by `ownerUid`. Defines schema (`fields` bounded to 120 items), name, icon, color, and lock state.
3. `/sharedLibraries/{libraryId}/members/{memberKey}` — Source of truth for invited accounts and granular permissions (`canView`, `canAdd`, `canEdit`, `canDelete`). `memberKey` is a bijective URL/ID-safe encoding of the lowercase email (`_` -> `__`, `@` -> `_a_`, `.` -> `_d_`, `+` -> `_p_`, `%` -> `_c_`).
4. `/sharedLibraries/{libraryId}/records/{recordId}` — Individual record documents. Access is strictly derived from the parent `/sharedLibraries/{libraryId}` owner OR an active `/members/{myEmailKey()}` document (instant revocation on delete).
5. `/sharedLibraries/{libraryId}/attachments/{attachmentId}` and `/chunks/{chunkId}` — Shared binary file payloads (inline up to ~500 KB or chunked up to 15 MB) gated by the same parent library ownership/member permissions (`canView` to read, `canAdd`/`canEdit` to upload, `canDelete`/owner to delete).
6. `/userSharedIndex/{memberKey}/libraries/{libraryId}` — Atomically synced index enabling invited users to list libraries shared with their verified email without `collectionGroup` queries.

## Phase 0: Core Data Invariants
- No unauthenticated reads or writes anywhere (`default-deny` catch-all).
- All writes and email-matched reads require `request.auth.token.email_verified == true`.
- `ownerUid`, `libraryId`, `recordId`, `memberKey`, `createdAt`, `createdByUid`, `createdByEmail` are immutable after creation.
- Every timestamp uses server timestamp (`request.time`) on create (`createdAt`, `updatedAt`) and update (`updatedAt`).
- Every document ID path variable matches `^[a-zA-Z0-9_\-]+$` and bounded size.
- Creating/updating/deleting a member document requires the matching `userSharedIndex/{memberKey}/libraries/{libraryId}` document to be updated atomically in the same batch (`existsAfter` / `getAfter`).

## Dirty Dozen Adversarial Payloads (Must All Be Rejected with `PERMISSION_DENIED`)
1. **Identity Spoofing on Library Create**: `ownerUid: "victim_uid"` while signed in as `attacker_uid`.
2. **Email Spoofing Attack**: `request.auth.token.email == "alice@example.com"` with `email_verified: false` attempting to read `userSharedIndex/{aliceKey}/libraries`.
3. **Shadow Field Injection**: Updating `sharedLibraries/{id}` with extra field `{ "isAdmin": true }`.
4. **Privilege Escalation by Viewer**: Member with `canView: true, canEdit: false` attempting to `update` a record.
5. **Delete Without Permission**: Member with `canEdit: true, canDelete: false` attempting to `delete` a record.
6. **Add Without Permission**: Member with `canView: true, canAdd: false` attempting to `create` a record.
7. **Revoked Member Access**: Former member removed from `/members/{memberKey}` attempting to `get` or `list` `/records`.
8. **Orphaned Invite (Non-Atomic Write)**: Owner creating `/members/{memberKey}` without writing `/userSharedIndex/{memberKey}/libraries/{libraryId}` in the same batch.
9. **Immutable Field Tampering**: Updating a record to change `ownerUid` or `createdAt` or `libraryId`.
10. **PII Leak (Blanket Profile Read)**: User B attempting `get` or `list` on `/users/{userA}`.
11. **Resource Poisoning / Oversized Array**: Creating a library with `fields` array size > 120 or `name` > 120 chars or invalid doc ID with spaces/slashes.
12. **Client-Spoofed Timestamp**: Creating a record with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
