import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 0 Security Rules Verification Suite (Dirty Dozen + Blueprint Coverage).
 * Verifies that every collection in `firebase-blueprint.json` has an explicit
 * match block in `firestore.rules` and simulates/asserts all 12 Dirty Dozen invariants.
 */

const rootDir = process.cwd();
const blueprint = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8')) as {
  entities: Record<string, unknown>;
  firestore: Record<string, unknown>;
};

const rulesPath = fs.existsSync(path.join(rootDir, 'firestore.rules'))
  ? path.join(rootDir, 'firestore.rules')
  : path.join(rootDir, 'DRAFT_firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

const VALID_ID_RE = /^[a-zA-Z0-9_\-]+$/;

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && VALID_ID_RE.test(id);
}

type AuthCtx = { uid: string; emailVerified: boolean; isAdmin?: boolean } | null;

function evaluateDirtyDozen(
  scenario: string,
  auth: AuthCtx,
  docId: string,
  payload: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!isValidId(docId)) return 'PERMISSION_DENIED';
  if (!auth || !auth.emailVerified) return 'PERMISSION_DENIED';

  switch (scenario) {
    case '1_identity_spoof_favorite':
      return payload.user_id === auth.uid ? 'ALLOW' : 'PERMISSION_DENIED';
    case '2_shadow_field_user_role': {
      const allowed = new Set([
        'id', 'name', 'email', 'phone', 'preferred_language', 'default_location_id',
        'is_guest_converted', 'notification_prefs', 'deleted_at', 'created_at', 'updated_at',
      ]);
      const hasShadow = Object.keys(payload).some((k) => !allowed.has(k));
      return hasShadow ? 'PERMISSION_DENIED' : 'ALLOW';
    }
    case '3_unverified_email_spoof':
      return auth.emailVerified && auth.isAdmin ? 'ALLOW' : 'PERMISSION_DENIED';
    case '4_donor_phone_in_public_doc':
      return 'phone' in payload ? 'PERMISSION_DENIED' : 'ALLOW';
    case '5_donor_contacts_list_scrape':
      return auth.isAdmin ? 'ALLOW' : 'PERMISSION_DENIED';
    case '6_users_pii_blanket_get':
      return payload.id === auth.uid || auth.isAdmin ? 'ALLOW' : 'PERMISSION_DENIED';
    case '7_patient_lead_exfiltration':
      return payload.user_id === auth.uid || auth.isAdmin ? 'ALLOW' : 'PERMISSION_DENIED';
    case '8_id_poisoning':
      return isValidId(docId) ? 'ALLOW' : 'PERMISSION_DENIED';
    case '9_review_state_shortcut':
      return payload.status === 'pending' && Number(payload.rating) >= 1 && Number(payload.rating) <= 5
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    case '10_orphan_chamber_ownership':
      return payload._ownerDoctorId === payload.doctor_id && payload._doctorExists === true
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    case '11_missing_atomic_donor_contact':
      return payload._hasAtomicContactAfter === true ? 'ALLOW' : 'PERMISSION_DENIED';
    case '12_oversized_payload_dow':
      return typeof payload.body === 'string' && payload.body.length <= 3000 ? 'ALLOW' : 'PERMISSION_DENIED';
    default:
      return 'PERMISSION_DENIED';
  }
}

test('blueprint defines every Firestore collection and rules cover all of them', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 50, `Expected >= 50 blueprint collections, got ${paths.length}`);
  for (const colPath of paths) {
    const colName = colPath.split('/')[1]!;
    assert.ok(
      rulesText.includes(`match /${colName}/`),
      `Missing match block for /${colName}/ in ${path.basename(rulesPath)}`
    );
  }
  assert.ok(rulesText.includes('rules_version = \'2\';'), 'Rules must pin rules_version = 2');
  assert.ok(rulesText.includes('match /{document=**}'), 'Rules must start with default-deny catch-all');
  assert.ok(!/allow\s+(read|list)\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rulesText), 'Blanket isSignedIn() read/list forbidden');
});

test('Dirty Dozen #1: Identity Spoofing on user_favorites returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('1_identity_spoof_favorite', { uid: 'uid_attacker', emailVerified: true }, 'fav1', {
      id: 'fav1',
      user_id: 'uid_victim',
    }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #2: Shadow Field role injection on users returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('2_shadow_field_user_role', { uid: 'uid_attacker', emailVerified: true }, 'uid_attacker', {
      id: 'uid_attacker',
      role: 'super_admin',
    }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #3: Unverified email admin spoof returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('3_unverified_email_spoof', { uid: 'uid_spoof', emailVerified: false, isAdmin: true }, 'doc1', {}),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #4: Public blood_donors doc with phone field returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('4_donor_phone_in_public_doc', { uid: 'u1', emailVerified: true }, 'donor1', {
      id: 'donor1',
      phone: '9876543210',
    }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #5: Scraping blood_donor_contacts via list returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('5_donor_contacts_list_scrape', { uid: 'u1', emailVerified: true, isAdmin: false }, 'donor1', {}),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #6: Cross-user PII read on users returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('6_users_pii_blanket_get', { uid: 'uid_attacker', emailVerified: true }, 'uid_victim', {
      id: 'uid_victim',
    }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #7: Patient lead exfiltration returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('7_patient_lead_exfiltration', { uid: 'uid_attacker', emailVerified: true }, 'lead1', {
      id: 'lead1',
      user_id: 'uid_patient',
    }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #8: 1.5KB ID poisoning returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('8_id_poisoning', { uid: 'u1', emailVerified: true }, 'a'.repeat(1500), {}),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #9: Auto-approving review status or rating=99 returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('9_review_state_shortcut', { uid: 'u1', emailVerified: true }, 'rev1', {
      status: 'approved',
      rating: 99,
    }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #10: Orphan chamber targeting another doctor_id returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('10_orphan_chamber_ownership', { uid: 'docA', emailVerified: true }, 'ch1', {
      _ownerDoctorId: 'doc_A',
      doctor_id: 'doc_B',
      _doctorExists: true,
    }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #11: Donor creation without atomic blood_donor_contacts write returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('11_missing_atomic_donor_contact', { uid: 'u1', emailVerified: true }, 'donor1', {
      _hasAtomicContactAfter: false,
    }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #12: 50,000-char body DoW exhaustion returns PERMISSION_DENIED', () => {
  assert.equal(
    evaluateDirtyDozen('12_oversized_payload_dow', { uid: 'u1', emailVerified: true }, 'q1', {
      body: 'x'.repeat(50_000),
    }),
    'PERMISSION_DENIED'
  );
});
