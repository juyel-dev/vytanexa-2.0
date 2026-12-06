import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillDaily, parseAnalyticsSummary } from './analytics-summary.ts';

const NOW = Date.parse('2026-12-02T10:00:00Z');
const ID = '00000000-0000-4000-8000-0000000000d1';

test('fillDaily gives one bucket per day, zero-filled, oldest first', () => {
  const out = fillDaily([{ date: '2026-12-02', count: 7 }, { date: '2026-11-30', count: 2 }], 4, NOW);
  assert.deepEqual(out, [
    { date: '2026-11-29', count: 0 },
    { date: '2026-11-30', count: 2 },
    { date: '2026-12-01', count: 0 },
    { date: '2026-12-02', count: 7 },
  ]);
});

test('fillDaily keeps totals above 5,000 exact and ignores days outside the window', () => {
  const out = fillDaily([{ date: '2026-12-02', count: 9000 }, { date: '2026-12-01', count: 4000 }, { date: '2026-01-01', count: 99 }], 2, NOW);
  assert.equal(out.reduce((s, d) => s + d.count, 0), 13000);
});

test('a well-formed summary parses; counts are not capped', () => {
  const s = parseAnalyticsSummary({
    daily: [{ date: '2026-12-02', count: 12000 }],
    top_doctors: [{ id: ID, count: 5100 }],
    top_searches: [{ query: 'fever', count: 5002 }],
    top_locations: [{ id: ID, count: 5100 }],
  });
  assert.equal(s.top_doctors[0]?.count, 5100);
  assert.equal(s.daily[0]?.count, 12000);
});

test('a malformed or missing payload fails closed with a generic message', () => {
  for (const bad of [null, {}, { daily: [], top_doctors: [], top_searches: [] }, { daily: [{ date: 'x', count: 1 }], top_doctors: [], top_searches: [], top_locations: [] }]) {
    assert.throws(() => parseAnalyticsSummary(bad), /Admin data could not be loaded/);
  }
});
