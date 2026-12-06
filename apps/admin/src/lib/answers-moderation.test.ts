import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeBulkOutcome,
  matchesAnswerSearch,
  resolveAnswerTab,
  summarizeBulk,
} from './answers-moderation.ts';

test('resolveAnswerTab accepts the three tabs and falls back to pending', () => {
  assert.equal(resolveAnswerTab('approved'), 'approved');
  assert.equal(resolveAnswerTab('rejected'), 'rejected');
  assert.equal(resolveAnswerTab('pending'), 'pending');
  assert.equal(resolveAnswerTab(undefined), 'pending');
  assert.equal(resolveAnswerTab(null), 'pending');
  assert.equal(resolveAnswerTab(''), 'pending');
  assert.equal(resolveAnswerTab('all'), 'pending');
  assert.equal(resolveAnswerTab('APPROVED'), 'pending');
  assert.equal(resolveAnswerTab(['rejected', 'approved']), 'rejected');
});

test('summarizeBulk: everything changed', () => {
  assert.deepEqual(summarizeBulk(['a', 'b'], ['b', 'a']), { updated: 2, skipped: 0, skippedIds: [] });
});

test('summarizeBulk: rows already moderated by someone else are reported as skipped', () => {
  assert.deepEqual(summarizeBulk(['a', 'b', 'c'], ['b']), { updated: 1, skipped: 2, skippedIds: ['a', 'c'] });
});

test('summarizeBulk: nothing changed and duplicate request ids count once', () => {
  assert.deepEqual(summarizeBulk(['a', 'a'], []), { updated: 0, skipped: 1, skippedIds: ['a'] });
  assert.deepEqual(summarizeBulk(['a', 'a', 'b'], ['a']), { updated: 1, skipped: 1, skippedIds: ['b'] });
});

test('describeBulkOutcome wording for approve / reject / partial', () => {
  assert.equal(describeBulkOutcome('approve', { updated: 3, skipped: 0 }), '✅ 3 টি অনুমোদিত');
  assert.equal(describeBulkOutcome('reject', { updated: 2, skipped: 0 }), '❌ 2 টি প্রত্যাখ্যাত');
  assert.equal(
    describeBulkOutcome('approve', { updated: 2, skipped: 1 }),
    '✅ 2 টি অনুমোদিত · 1 টি আগেই প্রক্রিয়া করা হয়েছিল'
  );
});

test('matchesAnswerSearch looks at body, question title and author, ignoring case and blanks', () => {
  const item = { body: 'Drink ORS slowly', question_title: 'Diarrhoea in child', author_name: 'Rahim' };
  assert.equal(matchesAnswerSearch(item, ''), true);
  assert.equal(matchesAnswerSearch(item, '   '), true);
  assert.equal(matchesAnswerSearch(item, 'ors'), true);
  assert.equal(matchesAnswerSearch(item, 'DIARRHOEA'), true);
  assert.equal(matchesAnswerSearch(item, 'rah'), true);
  assert.equal(matchesAnswerSearch(item, 'fever'), false);
  assert.equal(matchesAnswerSearch({ ...item, author_name: null }, 'rah'), false);
});
