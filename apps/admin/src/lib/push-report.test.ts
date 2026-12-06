import test from 'node:test';
import assert from 'node:assert/strict';
import { canRetry, describeSendError, RETRY_COOLDOWN_MS, summarize } from './push-report.ts';

test('summarize totals each status and the retryable devices', () => {
  const r = summarize([
    { status: 'sent', n: 120, retryable: 0 },
    { status: 'failed', n: 4, retryable: 3 },
    { status: 'skipped', n: 2, retryable: 2 },
    { status: 'removed', n: 5, retryable: 0 },
  ]);
  assert.deepEqual(r, { sent: 120, failed: 4, skipped: 2, removed: 5, retryable: 5, targeted: 131 });
});

test('summarize of nothing is all zero (bigint-like strings are handled)', () => {
  assert.equal(summarize([]).targeted, 0);
  assert.equal(summarize([{ status: 'sent', n: '7' as unknown as number, retryable: 0 }]).sent, 7);
});

const NOW = new Date('2026-11-29T10:00:00Z');
const withFailures = { sent: 10, failed: 2, skipped: 0, removed: 0, retryable: 2, targeted: 12 };

test('canRetry: only after dispatch, only with retryable devices', () => {
  assert.deepEqual(canRetry(withFailures, null, null, NOW), { ok: false, reason: 'not_sent' });
  assert.deepEqual(canRetry({ ...withFailures, retryable: 0 }, '2026-11-29T09:00:00Z', null, NOW), { ok: false, reason: 'nothing_to_retry' });
  assert.deepEqual(canRetry(withFailures, '2026-11-29T09:00:00Z', null, NOW), { ok: true });
});

test('canRetry enforces the cooldown between retries', () => {
  const recent = new Date(NOW.getTime() - 60_000).toISOString();
  const d = canRetry(withFailures, '2026-11-29T09:00:00Z', recent, NOW);
  assert.equal(d.ok, false);
  assert.equal(d.ok === false && d.reason, 'cooldown');
  assert.equal(d.ok === false && d.waitMs, RETRY_COOLDOWN_MS - 60_000);
  const old = new Date(NOW.getTime() - RETRY_COOLDOWN_MS - 1).toISOString();
  assert.deepEqual(canRetry(withFailures, '2026-11-29T09:00:00Z', old, NOW), { ok: true });
});

test('describeSendError never leaks endpoint urls and stays short', () => {
  assert.equal(describeSendError({ statusCode: 429 }), 'HTTP 429');
  assert.equal(describeSendError(new Error('fail at https://fcm.googleapis.com/fcm/send/abc')), 'fail at [url]');
  assert.ok(describeSendError(new Error('x'.repeat(500))).length <= 120);
  assert.equal(describeSendError(null), 'send failed');
});
