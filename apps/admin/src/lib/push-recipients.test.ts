import test from 'node:test';
import assert from 'node:assert/strict';
import { dropOptedOut, isOptedOut, preferenceKeyFor } from './push-recipients.ts';

test('only general pushes are gated by a preference', () => {
  assert.equal(preferenceKeyFor('general'), 'general');
  assert.equal(preferenceKeyFor('emergency'), null);
  assert.equal(preferenceKeyFor('personal'), null);
});

test('missing or true preference means opted in; only explicit false opts out', () => {
  assert.equal(isOptedOut(null, 'general'), false);
  assert.equal(isOptedOut({}, 'general'), false);
  assert.equal(isOptedOut({ general: true }, 'general'), false);
  assert.equal(isOptedOut({ general: false }, 'general'), true);
  assert.equal(isOptedOut('garbage', 'general'), false);
});

test('mixed batch: opted-out users dropped, guests and opted-in users kept', () => {
  const subs = [
    { id: 's1', user_id: 'a' },
    { id: 's2', user_id: 'b' },
    { id: 's3', user_id: null },
    { id: 's4', user_id: 'a' },
  ];
  const out = dropOptedOut(subs, new Set(['a']));
  assert.deepEqual(out.map((s) => s.id), ['s2', 's3']);
});

test('empty opt-out set keeps everyone', () => {
  const subs = [{ id: 's1', user_id: 'a' }];
  assert.equal(dropOptedOut(subs, new Set()).length, 1);
});
