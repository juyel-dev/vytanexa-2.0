import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReview, computeDiff, inventoryDiff, proposalRefusal, rowLabel, takeSnapshot } from './agent-review.ts';

const row = { id: '1', name: 'Dr A', slug: 'dr-a', phone: '9876543210', city: 'Cooch', updated_at: '2026-11-01T00:00:00Z', deleted_at: null };

test('rowLabel prefers name/title/question and trims', () => {
  assert.equal(rowLabel({ title: ' T ', slug: 's' }), 'T');
  assert.equal(rowLabel({ slug: 's' }), 's');
  assert.equal(rowLabel(null), null);
});

test('snapshot keeps only body keys that are columns', () => {
  const s = takeSnapshot(row, { city: 'X', chambers: [] }, 'doctor');
  assert.deepEqual(s.fields, { city: 'Cooch' });
  assert.equal(s.label, 'Dr A');
  assert.equal(s.updated_at, row.updated_at);
});

test('snapshot of personal entities masks contact data and drops the label', () => {
  const s = takeSnapshot({ ...row, name: 'Donor', phone: '9876543210' }, { phone: '1', name: 'n' }, 'blood_donor');
  assert.equal(s.label, null);
  assert.notEqual(s.fields.phone, '9876543210');
  assert.notEqual(s.fields.name, 'Donor');
});

test('computeDiff flags changes and unknown (non-column) fields', () => {
  const d = computeDiff({ city: 'Cooch', slug: 'a' }, { city: 'Cooch', slug: 'b', chambers: [1] }, 'doctor');
  assert.equal(d.find((r) => r.key === 'city')!.changed, false);
  assert.equal(d.find((r) => r.key === 'slug')!.changed, true);
  const c = d.find((r) => r.key === 'chambers')!;
  assert.equal(c.before_known, false);
  assert.equal(c.changed, true);
});

const base = { operation: 'doctors.update', method: 'PATCH' as const, body: { city: 'Siliguri' }, hasTarget: true };

test('review: untouched target is not stale and shows before/after', () => {
  const snap = takeSnapshot(row, base.body, 'doctor');
  const r = buildReview({ ...base, snapshot: snap, current: row });
  assert.equal(r.stale, false);
  assert.equal(r.kind, 'update');
  assert.deepEqual(r.diff.map((d) => [d.key, d.before, d.after]), [['city', 'Cooch', 'Siliguri']]);
});

test('review: edited after proposal (updated_at) is stale', () => {
  const snap = takeSnapshot(row, base.body, 'doctor');
  const r = buildReview({ ...base, snapshot: snap, current: { ...row, updated_at: '2026-11-02T00:00:00Z' } });
  assert.equal(r.stale, true);
});

test('review: changed field is stale and named even when updated_at is equal', () => {
  const snap = takeSnapshot(row, base.body, 'doctor');
  const r = buildReview({ ...base, snapshot: snap, current: { ...row, city: 'Dinhata' } });
  assert.equal(r.stale, true);
  assert.deepEqual(r.stale_keys, ['city']);
});

test('review: soft-deleted or missing target is stale + target_missing', () => {
  const snap = takeSnapshot(row, base.body, 'doctor');
  assert.equal(buildReview({ ...base, snapshot: snap, current: { ...row, deleted_at: 'x' } }).target_missing, true);
  const r = buildReview({ ...base, snapshot: snap, current: null });
  assert.equal(r.target_missing, true);
  assert.equal(r.stale, true);
});

test('review: create has no target and is never stale; delete has no diff', () => {
  const c = buildReview({ operation: 'polls.create', method: 'POST', body: { question: 'q' }, hasTarget: false, snapshot: null, current: null });
  assert.equal(c.kind, 'create');
  assert.equal(c.stale, false);
  assert.equal(c.diff[0]?.before_known, false);
  const d = buildReview({ operation: 'doctors.delete', method: 'DELETE', body: null, hasTarget: true, snapshot: takeSnapshot(row, null, 'doctor'), current: row });
  assert.equal(d.kind, 'delete');
  assert.equal(d.diff.length, 0);
  assert.equal(d.label, 'Dr A');
});

test('review: snapshot missing (older proposal) is not flagged stale', () => {
  assert.equal(buildReview({ ...base, snapshot: null, current: row }).stale, false);
});

test('reviews.reply is refused at proposal time unless the review is approved', () => {
  const body = { admin_reply: 'Thank you' };
  assert.equal(proposalRefusal('reviews.reply', { status: 'approved', deleted_at: null }, body), null);
  assert.ok(proposalRefusal('reviews.reply', { status: 'pending', deleted_at: null }, body));
  assert.ok(proposalRefusal('reviews.reply', { status: 'rejected', deleted_at: null }, body));
  assert.ok(proposalRefusal('reviews.reply', { status: 'approved', deleted_at: '2026-12-01T00:00:00Z' }, body));
});

test('clearing a reply and other operations are never refused', () => {
  const pending = { status: 'pending', deleted_at: null };
  assert.equal(proposalRefusal('reviews.reply', pending, { admin_reply: null }), null);
  assert.equal(proposalRefusal('reviews.reply', pending, { admin_reply: '   ' }), null);
  assert.equal(proposalRefusal('doctors.update', pending, { admin_reply: 'x' }), null);
  assert.equal(proposalRefusal('reviews.reply', null, body0()), null);
});
function body0() { return { admin_reply: 'x' }; }

test('inventoryDiff shows the current stock next to the proposed level', () => {
  const diff = inventoryDiff(
    [{ blood_group: 'A+', stock_level: 'available' }, { blood_group: 'O-', stock_level: 'low' }],
    { hospital_id: 'h', inventory: [{ blood_group: 'A+', stock_level: 'available' }, { blood_group: 'O-', stock_level: 'unavailable' }, { blood_group: 'B+', stock_level: 'low' }] }
  );
  assert.deepEqual(diff.map((d) => [d.key, d.before, d.after, d.changed]), [
    ['stock A+', 'available', 'available', false],
    ['stock O-', 'low', 'unavailable', true],
    ['stock B+', null, 'low', true],
  ]);
  assert.deepEqual(inventoryDiff([], { inventory: 'nope' }), []);
});

test('notifications: personal ones and already-pushed ones are refused for edits', () => {
  const live = { type: 'general', push_dispatched_at: null };
  assert.equal(proposalRefusal('notifications.update', live, { title: 'x' }), null);
  assert.ok(proposalRefusal('notifications.update', { type: 'general', push_dispatched_at: '2026-12-01T00:00:00Z' }, { title: 'x' }));
  assert.ok(proposalRefusal('notifications.update', { type: 'personal', push_dispatched_at: null }, { title: 'x' }));
  assert.ok(proposalRefusal('notifications.retry_push', { type: 'personal', push_dispatched_at: null }, null));
  // retrying only makes sense after a push, so a pushed notification is fine here
  assert.equal(proposalRefusal('notifications.retry_push', { type: 'general', push_dispatched_at: '2026-12-01T00:00:00Z' }, null), null);
});
