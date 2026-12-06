import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_BATCH, NO_FILTERS, distinct, filterItems, isBatchable, needsConfirmation, selectableIds, type BatchItem } from './agent-batch.ts';

const mk = (id: string, o: Partial<BatchItem> = {}): BatchItem => ({ id, operation: 'polls.create', tier: 'standard', agentName: 'hermes', stale: false, ...o });

test('critical and stale are never batchable', () => {
  assert.equal(isBatchable({ tier: 'standard', stale: false }), true);
  assert.equal(isBatchable({ tier: 'high', stale: false }), true);
  assert.equal(isBatchable({ tier: 'critical', stale: false }), false);
  assert.equal(isBatchable({ tier: 'standard', stale: true }), false);
});

test('filters combine', () => {
  const items = [mk('1'), mk('2', { tier: 'high' }), mk('3', { agentName: 'other' }), mk('4', { operation: 'x.y' })];
  assert.equal(filterItems(items, NO_FILTERS).length, 4);
  assert.deepEqual(filterItems(items, { ...NO_FILTERS, tier: 'high' }).map((a) => a.id), ['2']);
  assert.deepEqual(filterItems(items, { ...NO_FILTERS, agent: 'other' }).map((a) => a.id), ['3']);
  assert.deepEqual(filterItems(items, { tier: 'standard', agent: 'hermes', operation: 'x.y' }).map((a) => a.id), ['4']);
});

test('selectableIds skips unsafe items and caps the batch', () => {
  const many = Array.from({ length: 40 }, (_, i) => mk(String(i)));
  assert.equal(selectableIds(many).length, MAX_BATCH);
  assert.deepEqual(selectableIds([mk('a', { tier: 'critical' }), mk('b', { stale: true }), mk('c')]), ['c']);
});

test('distinct sorts and maps null to a dash', () => {
  assert.deepEqual(distinct(['b', null, 'a', 'b']), ['a', 'b', '—']);
});

test('needsConfirmation: critical, deletes and stale targets only', () => {
  assert.equal(needsConfirmation({ tier: 'standard', kind: 'update', stale: false }), false);
  assert.equal(needsConfirmation({ tier: 'high', kind: 'create', stale: false }), false);
  assert.equal(needsConfirmation({ tier: 'critical', kind: 'update', stale: false }), true);
  assert.equal(needsConfirmation({ tier: 'high', kind: 'delete', stale: false }), true);
  assert.equal(needsConfirmation({ tier: 'standard', kind: 'update', stale: true }), true);
  assert.equal(needsConfirmation({ tier: 'standard', stale: false }), false);
});
