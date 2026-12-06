import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limitReached, presetGrants, utcDayStart, type PresetOp } from './agent-presets.ts';

const ops: PresetOp[] = [
  { id: 'articles.create', tier: 'standard' },
  { id: 'articles.delete', tier: 'high' },
  { id: 'doctors.update', tier: 'standard' },
  { id: 'leads.set_status', tier: 'standard' },
  { id: 'polls.close', tier: 'standard' },
  { id: 'settings.flags', tier: 'critical' },
  { id: 'subscriptions.delete', tier: 'critical' },
];

test('reset stores nothing', () => assert.deepEqual(presetGrants('reset', ops), []));

test('read_only denies everything', () => {
  const g = presetGrants('read_only', ops);
  assert.equal(g.length, ops.length);
  assert.ok(g.every((x) => x.mode === 'deny'));
});

test('content_editor: allow content ops with a limit, deny deletes, leave the rest', () => {
  const g = Object.fromEntries(presetGrants('content_editor', ops).map((x) => [x.operation, x]));
  assert.equal(g['articles.create']?.mode, 'allow');
  assert.equal(g['articles.create']?.daily_limit, 30);
  assert.equal(g['articles.delete']?.mode, 'deny');
  assert.equal(g['doctors.update'], undefined);
  assert.equal(g['leads.set_status'], undefined);
});

test('moderator allows moderation ops only', () => {
  const g = Object.fromEntries(presetGrants('moderator', ops).map((x) => [x.operation, x]));
  assert.equal(g['leads.set_status']?.mode, 'allow');
  assert.equal(g['polls.close']?.daily_limit, 50);
  assert.equal(g['articles.create'], undefined);
});

test('no preset ever allows a critical operation', () => {
  for (const p of ['content_editor', 'moderator'] as const) {
    assert.ok(presetGrants(p, ops).filter((x) => x.mode === 'allow').every((x) => !x.operation.startsWith('settings.') && !x.operation.startsWith('subscriptions.')));
  }
});

test('limitReached', () => {
  assert.equal(limitReached(null, 999), false);
  assert.equal(limitReached(undefined, 5), false);
  assert.equal(limitReached(3, 2), false);
  assert.equal(limitReached(3, 3), true);
});

test('utcDayStart is midnight UTC', () => {
  assert.equal(utcDayStart(new Date('2026-11-23T23:59:59Z')), '2026-11-23T00:00:00.000Z');
});
