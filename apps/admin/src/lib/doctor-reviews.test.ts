import test from 'node:test';
import assert from 'node:assert/strict';
import { changeLines, formatValue, parseReviewDecision, parseRevisionId, reviewErrorFor } from './doctor-reviews.ts';

test('parseReviewDecision validates decision and restoreBadge', () => {
  assert.deepEqual(parseReviewDecision({ decision: 'approve', restoreBadge: true }), { decision: 'approve', restoreBadge: true });
  assert.deepEqual(parseReviewDecision({ decision: 'revert' }), { decision: 'revert', restoreBadge: false });
  assert.ok('error' in parseReviewDecision({ decision: 'maybe' }));
  assert.ok('error' in parseReviewDecision({ decision: 'approve', restoreBadge: 'yes' }));
  assert.ok('error' in parseReviewDecision(null));
});

test('parseRevisionId accepts plain positive integers only', () => {
  assert.equal(parseRevisionId('42'), 42);
  assert.equal(parseRevisionId('0'), null);
  assert.equal(parseRevisionId('-1'), null);
  assert.equal(parseRevisionId('4 2'), null);
  assert.equal(parseRevisionId('1e3'), null);
  assert.equal(parseRevisionId('9'.repeat(20)), null);
});

test('reviewErrorFor maps known database messages', () => {
  assert.equal(reviewErrorFor('revision_not_found')?.status, 404);
  assert.equal(reviewErrorFor('revision_not_pending')?.status, 409);
  assert.equal(reviewErrorFor('other'), null);
});

test('formatValue handles translations, lists and empties', () => {
  assert.equal(formatValue({ en: 'A', bn: 'B' }), 'en: A; bn: B');
  assert.equal(formatValue(['MBBS', 'MD']), 'MBBS, MD');
  assert.equal(formatValue(null), '—');
  assert.equal(formatValue([]), '—');
});

test('changeLines shows only reviewable fields and the badge flag', () => {
  const r = changeLines({
    before: { name_translations: { en: 'One' }, registration_no: 'WB-111', experience_years: 3 },
    after: { name_translations: { en: 'Two' }, registration_no: 'WB-999', experience_years: 4 },
    badge_removed: true,
  });
  assert.equal(r.badgeRemoved, true);
  assert.deepEqual(r.lines.map((l) => l.label), ['Name', 'Registration number']);
  assert.equal(r.lines[1]?.before, 'WB-111');
  assert.equal(r.lines[1]?.after, 'WB-999');
  assert.deepEqual(changeLines(null), { lines: [], badgeRemoved: false });
});
