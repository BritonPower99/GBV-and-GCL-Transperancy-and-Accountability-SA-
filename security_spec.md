# Security Specification — GBV & GCL Transparency and Accountability

## 1. Data Invariants
1. **PII Isolation**: User email addresses and notification preferences live exclusively in `/users/{userId}/private/info` and are readable only by `request.auth.uid == userId` or verified admin (`bopapebriton5@gmail.com` with `email_verified == true`).
2. **Identity Integrity**: Every user-authored record (`PublicProfile`, `CivicPost`, `PostComment`, `IncidentReport`, `ChatMessage`) enforces `authorId == request.auth.uid` (or `senderId == request.auth.uid`) on creation and immutability of ownership on update.
3. **Temporal Integrity**: `createdAt` on create and `updatedAt` on update must equal `request.time`.
4. **Master Gate & Relational Sync**: Comments under `/posts/{postId}/comments/{commentId}` require the parent post to exist via `exists()` and `postId` to match the path wildcard.
5. **Terminal State Locking**: Once an `IncidentReport` reaches `status == 'Resolved'`, non-admin clients cannot mutate it.
6. **Shadow Field & Payload Boundaries**: All collections enforce `keys().hasAll(...)` + `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, and explicit `.size()` bounds on all strings.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Public Profile**: `{ uid, displayName, civicRole, province, anonymousByDefault, isAdmin: true, createdAt, updatedAt }`.
2. **PII Leak Attempt**: Authenticated non-owner reading `/users/{otherUserId}/private/info`.
3. **Unverified Email Spoof**: Request with `request.auth.token.email == 'bopapebriton5@gmail.com'` and `email_verified == false` attempting admin report escalation.
4. **Author Spoofing on Post Create**: Authenticated user A creating `/posts/{postId}` with `authorId: 'user-B'`.
5. **Post Resource Exhaustion**: Creating a post with `content` length > 2000 characters or `postId` > 128 characters.
6. **Orphaned Comment Write**: Creating `/posts/nonexistent_post/comments/c1` where parent post does not exist.
7. **Owner Mutation on Post Update**: Author attempting to alter `authorId` or `createdAt` during an update.
8. **Fake Engagement Spike**: Updating `verificationStatus` to `'Verified Evidence'` by a non-admin post author.
9. **Terminal State Bypass on Report**: Non-admin attempting to reopen or modify an `IncidentReport` whose existing `status == 'Resolved'`.
10. **Status Shortcutting on Report**: Author changing `status` directly from `'Submitted'` to `'Resolved'` without admin review.
11. **Backdated Timestamp Attack**: Submitting `createdAt` set to a past timestamp instead of `request.time`.
12. **Blanket List Query Scraping**: Listing `/reports` without restricting to `visibility == 'public'`, `authorId == request.auth.uid`, or admin.
