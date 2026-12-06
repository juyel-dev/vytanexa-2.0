import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectionKind, formatDate, formatMinutes, formatPercent, plural, relativeTime, shortId, timeUntil } from './agent-format.ts';

const NOW = Date.parse('2026-11-24T12:00:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const ahead = (ms: number) => new Date(NOW + ms).toISOString();
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

test('relativeTime buckets', () => {
  assert.equal(relativeTime(ago(10_000), NOW), 'just now');
  assert.equal(relativeTime(ago(5 * MIN), NOW), '5 min ago');
  assert.equal(relativeTime(ago(3 * HOUR), NOW), '3 h ago');
  assert.equal(relativeTime(ago(2 * DAY), NOW), '2 d ago');
  assert.equal(relativeTime(ago(30 * DAY), NOW, 'UTC'), '25 Oct 2026');
  assert.equal(relativeTime('not a date', NOW), '—');
});

test('timeUntil buckets', () => {
  assert.equal(timeUntil(ago(1), NOW), 'expired');
  assert.equal(timeUntil(ahead(20 * MIN), NOW), 'in 20 min');
  assert.equal(timeUntil(ahead(23 * HOUR), NOW), 'in 23 h');
  assert.equal(timeUntil(ahead(5 * DAY), NOW), 'in 5 d');
});

test('formatMinutes / formatPercent / plural', () => {
  assert.equal(formatMinutes(0.4), '<1 min');
  assert.equal(formatMinutes(12.2), '12 min');
  assert.equal(formatMinutes(90), '1.5 h');
  assert.equal(formatMinutes(120), '2 h');
  assert.equal(formatMinutes(-1), '—');
  assert.equal(formatPercent(0.876), '88%');
  assert.equal(formatPercent(null), '—');
  assert.equal(plural(1, 'action'), '1 action');
  assert.equal(plural(3, 'action'), '3 actions');
});

test('formatDate uses a fixed English format', () => {
  assert.equal(formatDate('2026-11-24T12:00:00Z', 'UTC'), '24 Nov 2026');
});

test('connectionKind tells OAuth connections from API tokens', () => {
  assert.deepEqual(connectionKind('OAuth: Claude'), { kind: 'oauth', displayName: 'Claude' });
  assert.deepEqual(connectionKind('hermes-main'), { kind: 'api', displayName: 'hermes-main' });
});

test('shortId', () => {
  assert.equal(shortId('f25702ce-0e86-4c4e-ad97-73c7ffd005b4'), '05b4');
});
