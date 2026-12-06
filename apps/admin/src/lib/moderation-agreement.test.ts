import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autopilotReady, scoreAgreement, type Sample } from './moderation-agreement.ts';

const s = (o: Partial<Sample>): Sample => ({ type: 'reviews', action: 'approve', finalStatus: 'approved', humanDecided: true, ...o });
const get = (xs: Sample[], t: 'reviews' | 'questions' | 'reports' = 'reviews') => scoreAgreement(xs).find((a) => a.type === t)!;

test('agreement counts matches, misses and open items', () => {
  const a = get([
    s({}), s({}), s({ action: 'reject', finalStatus: 'rejected' }),
    s({ finalStatus: 'rejected' }),                 // false approve
    s({ action: 'reject', finalStatus: 'approved' }), // over-cautious, not a false approve
    s({ finalStatus: 'pending', humanDecided: false }),
  ]);
  assert.equal(a.suggested, 6);
  assert.equal(a.decided, 5);
  assert.equal(a.agree, 3);
  assert.equal(a.falseApprove, 1);
  assert.equal(a.open, 1);
  assert.equal(a.rate, 3 / 5);
});

test('items the agent itself moderated (humanDecided=false) never count', () => {
  const a = get([s({ humanDecided: false }), s({ humanDecided: false })]);
  assert.equal(a.decided, 0);
  assert.equal(a.rate, null);
});

test('types are scored separately; reports use resolve/dismiss', () => {
  const xs: Sample[] = [s({}), s({ type: 'reports', action: 'dismiss', finalStatus: 'dismissed' }), s({ type: 'reports', action: 'resolve', finalStatus: 'dismissed' })];
  assert.equal(get(xs, 'reports').decided, 2);
  assert.equal(get(xs, 'reports').falseApprove, 1);
  assert.equal(get(xs, 'questions').suggested, 0);
});

test('autopilotReady needs volume, agreement and almost no false approvals', () => {
  const many = (n: number, extra: Sample[] = []) => [...Array.from({ length: n }, () => s({})), ...extra];
  assert.equal(autopilotReady(get(many(49))), false);
  assert.equal(autopilotReady(get(many(50))), true);
  assert.equal(autopilotReady(get(many(95, Array.from({ length: 5 }, () => s({ action: 'reject', finalStatus: 'approved' }))))), true); // 95% and 0 false approves
  assert.equal(autopilotReady(get(many(94, Array.from({ length: 6 }, () => s({ action: 'reject', finalStatus: 'approved' }))))), false);
  assert.equal(autopilotReady(get(many(197, Array.from({ length: 3 }, () => s({ finalStatus: 'rejected' }))))), false); // 3/200 = 1.5% false approves
  assert.equal(autopilotReady(get(many(198, [s({ finalStatus: 'rejected' }), s({ finalStatus: 'rejected' })]))), true); // 2/200 = 1%
});
