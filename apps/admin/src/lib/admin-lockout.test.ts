import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockoutProblem, type LockoutInput } from './admin-lockout.ts';

const base: LockoutInput = {
  actorId: 'a',
  targetId: 'b',
  existing: { role: 'admin', is_active: true },
  change: {},
  otherActiveSuperAdmins: 1,
};
const make = (o: Partial<LockoutInput>): LockoutInput => ({ ...base, ...o });

test('changing another admin is allowed', () => {
  assert.equal(lockoutProblem(make({ change: { role: 'editor' } })), null);
  assert.equal(lockoutProblem(make({ change: { is_active: false } })), null);
});

test('nobody can change their own role, even super_admin with others around', () => {
  const self = { actorId: 'a', targetId: 'a', existing: { role: 'super_admin', is_active: true } };
  assert.ok(lockoutProblem(make({ ...self, change: { role: 'moderator' } })));
  assert.equal(lockoutProblem(make({ ...self, change: { role: 'super_admin' } })), null);
});

test('self deactivation is refused', () => {
  assert.ok(lockoutProblem(make({ actorId: 'a', targetId: 'a', change: { is_active: false } })));
});

test('the last active super_admin cannot be demoted or deactivated by someone else', () => {
  const last = { existing: { role: 'super_admin', is_active: true }, otherActiveSuperAdmins: 0 };
  assert.ok(lockoutProblem(make({ ...last, change: { role: 'admin' } })));
  assert.ok(lockoutProblem(make({ ...last, change: { is_active: false } })));
  assert.equal(lockoutProblem(make({ ...last, otherActiveSuperAdmins: 1, change: { role: 'admin' } })), null);
});

test('an inactive super_admin does not count as the last one', () => {
  assert.equal(lockoutProblem(make({ existing: { role: 'super_admin', is_active: false }, otherActiveSuperAdmins: 0, change: { role: 'admin' } })), null);
});
