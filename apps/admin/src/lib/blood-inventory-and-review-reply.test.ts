import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventorySchema } from './validations/blood.ts';
import { reviewPatchSchema } from './validations/reviews.ts';
import { OPERATION_TARGETS, buildReview, rowLabel, takeSnapshot } from './agent-review.ts';
import { redactAudit } from './audit-redact.ts';

const HOSPITAL = '11111111-1111-4111-8111-111111111111';
const row = (blood_group: string, stock_level = 'available') => ({ blood_group, stock_level });

test('inventorySchema accepts the 8 groups the admin UI always sends', () => {
  const all = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((g) => row(g));
  assert.equal(inventorySchema.safeParse({ hospital_id: HOSPITAL, inventory: all }).success, true);
});

test('inventorySchema accepts a partial update (agent sends only what it verified)', () => {
  assert.equal(inventorySchema.safeParse({ hospital_id: HOSPITAL, inventory: [row('O-', 'low')] }).success, true);
});

test('inventorySchema rejects empty, oversized and duplicate-group inventories', () => {
  assert.equal(inventorySchema.safeParse({ hospital_id: HOSPITAL, inventory: [] }).success, false);
  const dup = inventorySchema.safeParse({ hospital_id: HOSPITAL, inventory: [row('A+'), row('A+', 'low')] });
  assert.equal(dup.success, false);
  const nine = Array.from({ length: 9 }, () => row('A+'));
  assert.equal(inventorySchema.safeParse({ hospital_id: HOSPITAL, inventory: nine }).success, false);
});

test('inventorySchema rejects bad ids, groups and stock levels', () => {
  assert.equal(inventorySchema.safeParse({ hospital_id: 'nope', inventory: [row('A+')] }).success, false);
  assert.equal(inventorySchema.safeParse({ hospital_id: HOSPITAL, inventory: [row('C+')] }).success, false);
  assert.equal(inventorySchema.safeParse({ hospital_id: HOSPITAL, inventory: [row('A+', 'plenty')] }).success, false);
  assert.equal(inventorySchema.safeParse({ inventory: [row('A+')] }).success, false);
});

test('reviewPatchSchema: reply rules are unchanged (trim, 1000 chars, null clears, empty body is valid here)', () => {
  assert.deepEqual(reviewPatchSchema.parse({ admin_reply: '  ধন্যবাদ  ' }), { admin_reply: 'ধন্যবাদ' });
  assert.deepEqual(reviewPatchSchema.parse({ admin_reply: null }), { admin_reply: null });
  assert.equal(reviewPatchSchema.safeParse({ admin_reply: 'x'.repeat(1001) }).success, false);
  assert.equal(reviewPatchSchema.safeParse({ admin_reply: 'x'.repeat(1000) }).success, true);
  assert.equal(reviewPatchSchema.safeParse({ status: 'pending' }).success, false);
  assert.equal(reviewPatchSchema.safeParse({ status: 'approved', reason: 'ok' }).success, true);
  assert.equal(reviewPatchSchema.safeParse({}).success, true); // the route itself answers 400 "nothing to change"
});

test('approver review for reviews.reply shows which review is answered and the old vs new reply', () => {
  assert.deepEqual(OPERATION_TARGETS['reviews.reply'], { table: 'reviews', entity: 'review' });
  const current = {
    id: 'r1',
    review_text: 'ডাক্তার খুব ভালো, ধন্যবাদ। অপেক্ষার সময় একটু বেশি ছিল।',
    reviewer_name: 'Rahim',
    reviewer_phone: '9876543210',
    admin_reply: 'পুরনো জবাব',
    status: 'approved',
    updated_at: '2026-12-01T00:00:00Z',
  };
  const body = { admin_reply: 'নতুন জবাব' };
  assert.match(rowLabel(current) ?? '', /^ডাক্তার খুব ভালো/);
  const snap = takeSnapshot(current, body, 'review');
  assert.deepEqual(snap.fields, { admin_reply: 'পুরনো জবাব' }); // only the key the action writes: no reviewer phone/name
  const review = buildReview({ operation: 'reviews.reply', method: 'PATCH', body, hasTarget: true, snapshot: snap, current });
  assert.equal(review.kind, 'update');
  assert.equal(review.stale, false);
  assert.deepEqual(review.diff, [{ key: 'admin_reply', before: 'পুরনো জবাব', after: 'নতুন জবাব', before_known: true, changed: true }]);
  // someone edited the reply after the agent proposed it -> the approver is warned
  const edited = buildReview({ operation: 'reviews.reply', method: 'PATCH', body, hasTarget: true, snapshot: snap, current: { ...current, admin_reply: 'কেউ বদলে দিয়েছে' } });
  assert.equal(edited.stale, true);
  assert.deepEqual(edited.stale_keys, ['admin_reply']);
});

test('review_text as label does not leak personal fields of the other entities', () => {
  assert.equal(rowLabel({ name: 'Dr A', review_text: 'x' }), 'Dr A'); // name still wins
  assert.equal(rowLabel({ review_text: ' '.repeat(3) }), null);
  assert.equal(rowLabel({ review_text: 'a'.repeat(300) })!.length, 120);
  // the audit entity for reviews still masks the reviewer's contact data
  const masked = redactAudit({ reviewer_phone: '9876543210', admin_reply: 'ok' }, 'review') as Record<string, string>;
  assert.notEqual(masked.reviewer_phone, '9876543210');
});

import { agentReplyRefusal } from './validations/reviews.ts';

test('agentReplyRefusal: an agent may only reply to an approved, non-deleted review', () => {
  assert.equal(agentReplyRefusal({ status: 'approved', deleted_at: null }, 'ধন্যবাদ'), null);
  assert.match(agentReplyRefusal({ status: 'pending', deleted_at: null }, 'ধন্যবাদ')!, /অনুমোদিত/);
  assert.match(agentReplyRefusal({ status: 'rejected', deleted_at: null }, 'ধন্যবাদ')!, /অনুমোদিত/);
  assert.match(agentReplyRefusal({ status: 'approved', deleted_at: '2026-12-01T00:00:00Z' }, 'ধন্যবাদ')!, /অনুমোদিত/);
});

test('agentReplyRefusal: clearing a reply is always allowed, whatever the status', () => {
  for (const status of ['pending', 'rejected', 'approved']) {
    assert.equal(agentReplyRefusal({ status }, null), null);
    assert.equal(agentReplyRefusal({ status }, ''), null);
    assert.equal(agentReplyRefusal({ status }, '   '), null);
    assert.equal(agentReplyRefusal({ status }, undefined), null);
  }
});
