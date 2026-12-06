import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInviteUrl,
  claimErrorFor,
  generateInviteToken,
  hashInviteToken,
  INVITE_DEFAULT_DAYS,
  inviteExpiry,
  inviteMessage,
  parseDecision,
  parseInviteDays,
} from './doctor-claims.ts';

test('invite tokens are long, url-safe and unique', () => {
  const a = generateInviteToken();
  const b = generateInviteToken();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
});

test('hash matches the SHA-256 hex the database computes', () => {
  // sha256("abc") — same function as encode(sha256(convert_to(token,'UTF8')),'hex') in SQL.
  assert.equal(hashInviteToken('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('invite days: default, bounds and junk', () => {
  assert.equal(parseInviteDays(undefined), INVITE_DEFAULT_DAYS);
  assert.equal(parseInviteDays(1), 1);
  assert.equal(parseInviteDays(30), 30);
  assert.equal(parseInviteDays(0), null);
  assert.equal(parseInviteDays(31), null);
  assert.equal(parseInviteDays(2.5), null);
  assert.equal(parseInviteDays('7'), null);
});

test('inviteExpiry adds whole days', () => {
  const now = new Date('2026-12-05T00:00:00.000Z');
  assert.equal(inviteExpiry(7, now).toISOString(), '2026-12-12T00:00:00.000Z');
});

test('invite url keeps the token in the fragment and trims the origin', () => {
  assert.equal(buildInviteUrl('tok', 'https://example.com/'), 'https://example.com/doctor/join#token=tok');
});

test('invite message carries the link, expiry and no double title', () => {
  const m = inviteMessage('Dr. Mousumi Das', 'https://x/doctor/join#token=t', 1);
  assert.match(m, /^Hello Dr\. Mousumi Das,/);
  assert.match(m, /expires in 1 day\./);
  assert.ok(m.includes('https://x/doctor/join#token=t'));
});

test('parseDecision validates decision, note and replace', () => {
  assert.deepEqual(parseDecision({ decision: 'approve', note: '  ok  ', replace: true }), {
    decision: 'approve',
    note: 'ok',
    replace: true,
  });
  assert.deepEqual(parseDecision({ decision: 'reject' }), { decision: 'reject', note: null, replace: false });
  assert.ok('error' in parseDecision({ decision: 'maybe' }));
  assert.ok('error' in parseDecision({ decision: 'approve', note: 'x'.repeat(1001) }));
  assert.ok('error' in parseDecision({ decision: 'approve', replace: 'yes' }));
  assert.ok('error' in parseDecision(null));
});

test('claimErrorFor maps known DB messages and ignores others', () => {
  assert.equal(claimErrorFor('doctor_already_claimed')?.status, 409);
  assert.equal(claimErrorFor('claim_not_found')?.status, 404);
  assert.equal(claimErrorFor('claim_not_pending')?.status, 409);
  assert.equal(claimErrorFor('something else'), null);
  assert.equal(claimErrorFor(undefined), null);
});
