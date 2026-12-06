import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeLabel, dayGroupOf, groupByDay, unreadCount } from './notification-groups.ts';

const NOW = new Date(2026, 10, 28, 15, 0, 0); // 28 Nov 2026, 15:00 local

test('dayGroupOf buckets by local calendar day', () => {
  assert.equal(dayGroupOf(new Date(2026, 10, 28, 0, 5).toISOString(), NOW), 'today');
  assert.equal(dayGroupOf(new Date(2026, 10, 27, 23, 59).toISOString(), NOW), 'yesterday');
  assert.equal(dayGroupOf(new Date(2026, 10, 27, 0, 0).toISOString(), NOW), 'yesterday');
  assert.equal(dayGroupOf(new Date(2026, 10, 26, 23, 59).toISOString(), NOW), 'earlier');
  assert.equal(dayGroupOf('garbage', NOW), 'earlier');
});

test('a timestamp slightly in the future still counts as today', () => {
  assert.equal(dayGroupOf(new Date(2026, 10, 28, 16, 0).toISOString(), NOW), 'today');
});

test('groupByDay keeps order and drops empty groups', () => {
  const items = [
    { id: 'a', created_at: new Date(2026, 10, 28, 9).toISOString() },
    { id: 'b', created_at: new Date(2026, 10, 25, 9).toISOString() },
    { id: 'c', created_at: new Date(2026, 10, 20, 9).toISOString() },
  ];
  const g = groupByDay(items, NOW);
  assert.deepEqual(g.map((x) => x.group), ['today', 'earlier']);
  assert.deepEqual(g[1]!.items.map((x) => x.id), ['b', 'c']);
});

test('unreadCount and badgeLabel', () => {
  assert.equal(unreadCount(['a', 'b', 'c'], new Set(['b'])), 2);
  assert.equal(badgeLabel(0), '');
  assert.equal(badgeLabel(7), '7');
  assert.equal(badgeLabel(9), '9');
  assert.equal(badgeLabel(10), '9+');
  assert.equal(badgeLabel(50), '9+');
});
