# Vytanexa Security Rules Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Master Gate & Default Deny**: Every document path not explicitly matched is denied (`allow read, write: if false`).
2. **Verified Identity**: All authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **RBAC Isolation**: Admin privileges are derived strictly from `/admin_users/$(request.auth.uid)` (`is_active == true`) or verified custom/email-bound admin records — never from client-writable `users` profile fields.
4. **PII Split (DPDP Act 2023)**:
   - Public `blood_donors` documents NEVER store or expose donor phone numbers (`!('phone' in incoming())`).
   - Donor phone numbers live in `blood_donor_contacts/{donorId}`, readable only by owner, active admin, or authenticated verified users per document (`get`) when `consent_contact == true && verification_status == 'verified' && deleted_at == null` (list queries blocked to prevent bulk scraping).
   - `users/{userId}`, `leads/{leadId}`, `data_reports/{reportId}`, `page_submissions/{subId}`, `audit_logs/{logId}`, `admin_users/{adminId}`, `oauth_*`, `agent_*` block all unauthenticated/non-owner `get` and `list` queries.
5. **Relational & Atomicity Guarantees (`exists()` / `existsAfter()`)**:
   - Creating `blood_donors/{donorId}` requires `existsAfter(/databases/$(database)/documents/blood_donor_contacts/$(donorId))`.
   - Creating/updating `chambers/{chamberId}` by a doctor owner requires `get(/databases/$(database)/documents/doctor_accounts/$(request.auth.uid)).data.doctor_id == incoming().doctor_id` and `exists(/databases/$(database)/documents/doctors/$(incoming().doctor_id))`.
   - Creating `user_favorites/{favId}`, `doctor_claims/{claimId}`, `notification_reads/{readId}` binds `incoming().user_id == request.auth.uid` (and immutable on update).
6. **Terminal State Locking & Field Allowlists**:
   - Once `doctor_claims.status`, `doctor_photo_submissions.status`, `reviews.status`, or `leads.status` reaches a terminal/decided state, non-admin users cannot mutate it.
   - Users creating `reviews`, `questions`, or `doctor_claims` cannot set `status` to `'approved'` or inject shadow fields (`isAdmin`, `role`, `verification_status`).
7. **ID & Size Hardening (Denial-of-Wallet Guard)**:
   - Every document ID path parameter validates `isValidId(id)` (`^[a-zA-Z0-9_\\-]+$`, `<= 128` chars).
   - Every string field enforces `.size()` bounds; every array enforces `.size() <= MAX` + element type guard.

---

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing on `user_favorites`**: Signed-in user `uid_attacker` attempts `create` on `user_favorites/fav1` with `user_id: "uid_victim"`. -> **Expected: PERMISSION_DENIED**
2. **Shadow Field Privilege Escalation on `users`**: Signed-in user `uid_attacker` creates/updates `users/uid_attacker` adding `"role": "super_admin"` or `"isAdmin": true`. -> **Expected: PERMISSION_DENIED**
3. **Unverified Email Spoof**: Caller with `email: "admin@example.com"` and `email_verified: false` attempts admin write or PII read. -> **Expected: PERMISSION_DENIED**
4. **Donor Phone PII Injection in Public `blood_donors`**: User creates `blood_donors/d1` including `"phone": "9876543210"` to leak phone in public directory. -> **Expected: PERMISSION_DENIED**
5. **Bulk Scraping of `blood_donor_contacts` (`list`)**: Signed-in user runs collection `list` query on `blood_donor_contacts` to harvest all donor numbers. -> **Expected: PERMISSION_DENIED**
6. **PII Blanket Read on `users`**: Authenticated non-admin user `uid_attacker` calls `get` on `users/uid_victim`. -> **Expected: PERMISSION_DENIED**
7. **Patient Lead Exfiltration**: Authenticated non-admin user `uid_attacker` calls `list` or `get` on `leads` / `leads/lead1` belonging to another patient. -> **Expected: PERMISSION_DENIED**
8. **ID Poisoning (1.5 KB Document ID)**: Attacker attempts write to `reviews/<1500-char-id>` or `reviews/..%2Fadmin`. -> **Expected: PERMISSION_DENIED**
9. **Rating / State Shortcutting on `reviews`**: User creates a review with `status: "approved"` or `rating: 99`, or updates an already `approved` review. -> **Expected: PERMISSION_DENIED**
10. **Orphaned Chamber Ownership Bypass**: Doctor owner `uid_docA` tries creating a chamber with `doctor_id: "doc_B"` (another doctor's ID). -> **Expected: PERMISSION_DENIED**
11. **Missing Atomic Contact on Donor Registration**: User creates `blood_donors/d1` without atomically creating `blood_donor_contacts/d1` in the same batch. -> **Expected: PERMISSION_DENIED**
12. **Oversized Array / String Exhaustion (DoW)**: User submits `questions/q1` with a 50,000-character body or >20 tags. -> **Expected: PERMISSION_DENIED**
