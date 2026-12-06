import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renamedTokenName } from './token-name.ts';

test('80-char OAuth label stays within 80 and keeps prefix', () => {
  const n = renamedTokenName('OAuth: Claude', 'x'.repeat(80));
  assert.ok(n.length <= 80 && n.startsWith('OAuth: '));
  assert.equal(n.length, 80);
});
test('80-char static token label is kept intact', () => {
  assert.equal(renamedTokenName('CI bot', 'y'.repeat(80)).length, 80);
});
test('prefix is not doubled; static token never gains a prefix', () => {
  assert.equal(renamedTokenName('OAuth: A', 'OAuth: B'), 'OAuth: B');
  assert.equal(renamedTokenName('bot', 'new'), 'new');
});
