import test from 'node:test';
import assert from 'node:assert/strict';
import { appendUnique, batches, cursorAfter, olderThanFilter, parseCursor } from './notification-paging.ts';

const ID = '8f6d3ce9-c6f2-4a21-9021-e87542d8d6b8';

test('parseCursor accepts a valid pair and normalises the timestamp', () => {
  const c = parseCursor('2026-11-28T03:33:07.188+00:00', ID);
  assert.deepEqual(c, { created_at: '2026-11-28T03:33:07.188Z', id: ID });
});

test('parseCursor rejects missing, malformed or injected values', () => {
  assert.equal(parseCursor(null, ID), null);
  assert.equal(parseCursor('2026-11-28T03:33:07Z', null), null);
  assert.equal(parseCursor('not a date', ID), null);
  assert.equal(parseCursor('2026-11-28T03:33:07Z', 'x),id.gt.0'), null);
});

test('olderThanFilter is a strict keyset condition', () => {
  const f = olderThanFilter({ created_at: '2026-11-28T03:33:07.188Z', id: ID });
  assert.equal(f, `created_at.lt.2026-11-28T03:33:07.188Z,and(created_at.eq.2026-11-28T03:33:07.188Z,id.lt.${ID})`);
});

test('cursorAfter uses the last item, null when empty', () => {
  assert.equal(cursorAfter([]), null);
  assert.deepEqual(cursorAfter([{ id: 'a', created_at: 't1' }, { id: 'b', created_at: 't2' }]), { id: 'b', created_at: 't2' });
});

test('appendUnique drops overlapping ids and keeps order', () => {
  const out = appendUnique([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]);
  assert.deepEqual(out.map((x) => x.id), ['a', 'b', 'c']);
});

test('batches split into request-sized chunks', () => {
  assert.deepEqual(batches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(batches([], 2), []);
});
