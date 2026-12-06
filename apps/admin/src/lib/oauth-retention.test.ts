import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expiredConnectionTokenIds } from './oauth-retention.ts';

const now = new Date('2026-11-27T00:00:00Z');
const d = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
const row = (id: string, revoked: string | null, expires: string | null) => ({ agent_token_id: id, agent_tokens: { revoked_at: revoked, expires_at: expires } });

test('purges only connections ended >90 days ago', () => {
  const rows = [row('old-revoked', d(91), null), row('old-expired', null, d(100)), row('recent', d(10), null), row('active', null, null), row('future', null, new Date(now.getTime() + 864e5).toISOString())];
  assert.deepEqual(expiredConnectionTokenIds(rows, new Set(), now).sort(), ['old-expired', 'old-revoked']);
});
test('keeps tokens with recorded actions (FK restrict, history)', () => {
  assert.deepEqual(expiredConnectionTokenIds([row('a', d(200), null)], new Set(['a']), now), []);
});
test('handles missing token row and array shape', () => {
  assert.deepEqual(expiredConnectionTokenIds([{ agent_token_id: 'x', agent_tokens: null }, { agent_token_id: 'y', agent_tokens: [{ revoked_at: d(95), expires_at: null }] }], new Set(), now), ['y']);
});
