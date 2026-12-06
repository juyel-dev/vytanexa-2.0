import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedPhotoPath, parsePhotoDecision, photoErrorFor } from './doctor-photos.ts';

test('parsePhotoDecision validates decision and note', () => {
  assert.deepEqual(parsePhotoDecision({ decision: 'approve' }), { decision: 'approve', note: null });
  assert.deepEqual(parsePhotoDecision({ decision: 'reject', note: '  blurry  ' }), { decision: 'reject', note: 'blurry' });
  assert.ok('error' in parsePhotoDecision({ decision: 'later' }));
  assert.ok('error' in parsePhotoDecision({ decision: 'reject', note: 'x'.repeat(501) }));
  assert.ok('error' in parsePhotoDecision(undefined));
});

test('approved path matches the database check', () => {
  assert.equal(approvedPhotoPath('d', 's'), 'd/s.webp');
});

test('photoErrorFor maps known database messages', () => {
  assert.equal(photoErrorFor('photo_not_found')?.status, 404);
  assert.equal(photoErrorFor('photo_not_pending')?.status, 409);
  assert.equal(photoErrorFor('nope'), null);
});
