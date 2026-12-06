import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROUPS, MODE_META, OPERATION_TITLES, SCOPES, SCOPE_META, TIER_META, groupId, groupOperations, groupTitle, hasExplicitTitle, humanize, operationTitle, statusMeta } from './agent-labels.ts';

/** Every operation id declared in the registry source (op({ id: '...' })). */
function registeredIds(): string[] {
  const src = readFileSync(new URL('./agent-operations.ts', import.meta.url), 'utf8');
  return [...src.matchAll(/op\(\{\s*id:\s*'([a-z_.]+)'/g)].map((m) => m[1]!);
}

test('registry source is parsed (guards the drift test below)', () => {
  assert.ok(registeredIds().length >= 40);
});

test('every registered operation has an explicit human title', () => {
  const missing = registeredIds().filter((id) => !hasExplicitTitle(id));
  assert.deepEqual(missing, [], `Add titles to OPERATION_TITLES in agent-labels.ts for: ${missing.join(', ')}`);
});

test('no stale titles for operations that no longer exist', () => {
  const ids = new Set(registeredIds());
  const stale = Object.keys(OPERATION_TITLES).filter((id) => !ids.has(id));
  assert.deepEqual(stale, []);
});

test('every registered operation belongs to a known group', () => {
  const known = new Set(GROUPS.map((g) => g.id));
  const unknown = [...new Set(registeredIds().map(groupId))].filter((g) => !known.has(g));
  assert.deepEqual(unknown, [], `Add groups to GROUPS in agent-labels.ts for: ${unknown.join(', ')}`);
});

test('titles contain only ASCII letters/punctuation (English UI)', () => {
  for (const t of Object.values(OPERATION_TITLES)) assert.match(t, /^[\x20-\x7e…]+$/u, t);
});

test('humanize falls back gracefully', () => {
  assert.equal(humanize('foo_bar.do_it'), 'Do it foo bar');
  assert.equal(operationTitle('unknown.thing'), 'Thing unknown');
  assert.equal(operationTitle('doctors.update'), 'Edit doctor');
});

test('groupOperations keeps display order and puts unknown groups last', () => {
  const ops = [{ id: 'zzz.x' }, { id: 'settings.flags' }, { id: 'doctors.update' }, { id: 'doctors.delete' }, { id: 'aaa.y' }];
  const groups = groupOperations(ops);
  assert.deepEqual(groups.map((g) => g.id), ['doctors', 'settings', 'aaa', 'zzz']);
  assert.equal(groups[0]!.items.length, 2);
  assert.equal(groupTitle('settings'), 'Site settings');
});

test('metadata is complete', () => {
  assert.deepEqual(Object.keys(TIER_META).sort(), ['critical', 'high', 'standard']);
  assert.deepEqual(Object.keys(MODE_META).sort(), ['allow', 'approve', 'deny']);
  assert.deepEqual([...SCOPES].sort(), Object.keys(SCOPE_META).sort());
});

test('statusMeta covers every action status and tolerates unknown ones', () => {
  for (const s of ['pending', 'executing', 'executed', 'failed', 'declined', 'expired', 'cancelled']) {
    assert.ok(statusMeta(s).label.length > 0);
  }
  assert.equal(statusMeta('weird').label, 'weird');
});
