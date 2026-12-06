import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEASE_MS,
  PROMPT_LEASE_KEY,
  isHeldByOther,
  parseLease,
  readLease,
  releaseLeaseIfOwned,
  writeLease,
  type LeaseStorage,
} from './install-prompt-lease.ts';

function memoryStorage(): LeaseStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

test('parseLease rejects malformed values', () => {
  assert.equal(parseLease(null), null);
  assert.equal(parseLease('not json'), null);
  assert.equal(parseLease('{"token":1,"expiresAt":2}'), null);
  assert.deepEqual(parseLease('{"token":"a","expiresAt":5}'), { token: 'a', expiresAt: 5 });
});

test('writeLease stores token and expiry, readLease returns it', () => {
  const s = memoryStorage();
  assert.equal(writeLease('tab-1', 1_000, s), true);
  assert.deepEqual(readLease(s), { token: 'tab-1', expiresAt: 1_000 + LEASE_MS });
});

test('isHeldByOther only for a live lease owned by someone else', () => {
  const lease = { token: 'a', expiresAt: 10_000 };
  assert.equal(isHeldByOther(lease, 'b', 5_000), true);
  assert.equal(isHeldByOther(lease, 'a', 5_000), false); // own lease
  assert.equal(isHeldByOther(lease, 'b', 10_000), false); // expired
  assert.equal(isHeldByOther(null, 'b', 5_000), false);
});

test('releaseLeaseIfOwned never removes another tab\'s lease', () => {
  const s = memoryStorage();
  writeLease('tab-1', 0, s);
  assert.equal(releaseLeaseIfOwned('tab-2', s), false);
  assert.ok(s.data.has(PROMPT_LEASE_KEY));
  assert.equal(releaseLeaseIfOwned('tab-1', s), true);
  assert.equal(s.data.has(PROMPT_LEASE_KEY), false);
});

test('storage failures are swallowed (fail closed)', () => {
  const broken: LeaseStorage = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('denied'); },
    removeItem: () => { throw new Error('denied'); },
  };
  assert.equal(readLease(broken), null);
  assert.equal(writeLease('t', 0, broken), false);
  assert.equal(releaseLeaseIfOwned('t', broken), false);
  assert.equal(writeLease('t', 0, null), false);
});
