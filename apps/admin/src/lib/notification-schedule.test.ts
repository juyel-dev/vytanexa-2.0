import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryState, expiryAfterPublish, resolveSend } from './notification-schedule.ts';

const NOW = new Date('2026-11-29T10:00:00Z');
const base = { is_active: true, is_draft: false, publish_at: null, expires_at: null };

test('deliveryState covers every lifecycle state', () => {
  assert.equal(deliveryState({ ...base, is_draft: true }, NOW), 'draft');
  assert.equal(deliveryState({ ...base, is_active: false }, NOW), 'inactive');
  assert.equal(deliveryState({ ...base, expires_at: '2026-11-29T09:00:00Z' }, NOW), 'expired');
  assert.equal(deliveryState({ ...base, publish_at: '2026-11-29T12:00:00Z' }, NOW), 'scheduled');
  assert.equal(deliveryState({ ...base, publish_at: '2026-11-29T09:00:00Z' }, NOW), 'live');
  assert.equal(deliveryState(base, NOW), 'live');
});

test('a draft wins over everything else', () => {
  assert.equal(deliveryState({ ...base, is_draft: true, is_active: false }, NOW), 'draft');
});

test('resolveSend: now, draft and schedule', () => {
  assert.deepEqual(resolveSend('now', null, NOW), { ok: true, is_draft: false, publish_at: null });
  assert.deepEqual(resolveSend('draft', null, NOW), { ok: true, is_draft: true, publish_at: null });
  const ok = resolveSend('schedule', new Date('2026-11-29T12:00:00Z'), NOW);
  assert.deepEqual(ok, { ok: true, is_draft: false, publish_at: '2026-11-29T12:00:00.000Z' });
});

test('resolveSend rejects missing, past, too-soon and too-far schedules', () => {
  assert.equal(resolveSend('schedule', null, NOW).ok, false);
  assert.equal(resolveSend('schedule', new Date('2026-11-29T09:00:00Z'), NOW).ok, false);
  assert.equal(resolveSend('schedule', new Date('2026-11-29T10:00:30Z'), NOW).ok, false);
  assert.equal(resolveSend('schedule', new Date('2028-01-01T00:00:00Z'), NOW).ok, false);
});

test('expiry must come after the publish moment', () => {
  assert.equal(expiryAfterPublish(null, null, NOW), null);
  assert.equal(expiryAfterPublish(new Date('2026-11-30T00:00:00Z'), null, NOW), null);
  assert.notEqual(expiryAfterPublish(new Date('2026-11-29T09:00:00Z'), null, NOW), null);
  // scheduled for tomorrow noon: an expiry tomorrow morning is invalid
  assert.notEqual(expiryAfterPublish(new Date('2026-11-30T06:00:00Z'), new Date('2026-11-30T12:00:00Z'), NOW), null);
});
