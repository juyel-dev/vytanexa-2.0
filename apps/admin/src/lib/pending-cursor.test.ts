import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterFilter, encodeCursor, parseCursor } from './pending-cursor.ts';

const id = '3f2b8a3e-5b4a-4c1e-9d7a-0a1b2c3d4e5f';
const ts = '2026-11-26T10:00:00.123456+00:00';

test('round-trips a composite cursor', () => {
  assert.deepEqual(parseCursor(encodeCursor(ts, id)), { ts, id });
});
test('bare timestamp still accepted', () => {
  assert.deepEqual(parseCursor(ts), { ts, id: null });
  assert.equal(afterFilter({ ts, id: null }), `created_at.gt."${ts}"`);
});
test('equal timestamps are not skipped: filter includes same-ts rows with greater id', () => {
  const f = afterFilter({ ts, id });
  assert.ok(f.includes(`created_at.gt."${ts}"`));
  assert.ok(f.includes(`and(created_at.eq."${ts}",id.gt.${id})`));
});
test('rejects junk and filter-injection attempts', () => {
  for (const bad of ['', 'x', `${ts}|nope`, `${ts}|${id}|x`, `2026-11-26T10:00:00Z),id.gt.0|${id}`, `${ts}"),(x`]) assert.equal(parseCursor(bad), null, bad);
});
