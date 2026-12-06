import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRangeNotSatisfiable, readPageWithRangeFallback, requireReadCount, requireReadData } from './admin-read.ts';

test('a successful empty list remains a legitimate empty state', () => {
  assert.deepEqual(requireReadData([], null), []);
});

test('a failed list read throws instead of becoming an empty list', () => {
  assert.throws(
    () => requireReadData(null, { message: 'permission denied: private detail' }),
    /Admin data could not be loaded/
  );
});

test('backend error details are not exposed in the thrown message', () => {
  assert.throws(
    () => requireReadData(null, { message: 'secret database diagnostic' }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, 'Admin data could not be loaded. Please try again.');
      assert.equal(error.message.includes('secret database diagnostic'), false);
      return true;
    }
  );
});

test('a successful exact zero remains zero', () => {
  assert.equal(requireReadCount(0, null), 0);
});

test('a failed count read throws instead of becoming zero', () => {
  assert.throws(
    () => requireReadCount(null, { message: 'count query failed' }),
    /Admin data could not be loaded/
  );
});

test('a null exact count is not silently treated as zero', () => {
  assert.throws(() => requireReadCount(null, null), /Admin data could not be loaded/);
});

test('range-not-satisfiable is recognised by PostgREST code or HTTP status only', () => {
  assert.equal(isRangeNotSatisfiable({ error: { code: 'PGRST103' } }), true);
  assert.equal(isRangeNotSatisfiable({ error: null, status: 416 }), true);
  assert.equal(isRangeNotSatisfiable({ error: { code: '42501' }, status: 403 }), false);
  assert.equal(isRangeNotSatisfiable({ error: null, status: 200 }), false);
});

test('a page past the end falls back to the exact total with no rows', async () => {
  const calls: number[] = [];
  const res = await readPageWithRangeFallback(async (page) => {
    calls.push(page);
    return page === 1
      ? { data: ['a', 'b'], count: 2, error: null, status: 200 }
      : { data: null, count: null, error: { code: 'PGRST103' }, status: 416 };
  }, 7);
  assert.deepEqual(calls, [7, 1]);
  assert.equal(res.count, 2);
  assert.deepEqual(res.data, []);
  assert.equal(res.error, null);
});

test('an in-range page is returned as read, with a single query', async () => {
  let calls = 0;
  const res = await readPageWithRangeFallback(async () => {
    calls += 1;
    return { data: ['x'], count: 30, error: null, status: 200 };
  }, 2);
  assert.equal(calls, 1);
  assert.deepEqual(res.data, ['x']);
});

test('other errors are not masked by the fallback', async () => {
  let calls = 0;
  const res = await readPageWithRangeFallback(async () => {
    calls += 1;
    return { data: null, count: null, error: { code: '42501' }, status: 403 };
  }, 3);
  assert.equal(calls, 1);
  assert.throws(() => requireReadCount(res.count, res.error), /Admin data could not be loaded/);
});

test('a failure while re-reading page 1 is returned, not hidden', async () => {
  const res = await readPageWithRangeFallback(async (page) =>
    page === 1
      ? { data: null, count: null, error: { code: 'XX000' }, status: 500 }
      : { data: null, count: null, error: { code: 'PGRST103' }, status: 416 }, 4);
  assert.throws(() => requireReadCount(res.count, res.error), /Admin data could not be loaded/);
});
