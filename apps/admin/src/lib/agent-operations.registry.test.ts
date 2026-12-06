import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { effectiveMode, resolvePath, validateBodyShape, type PolicyOperation } from './agent-policy.ts';

/**
 * agent-operations.ts cannot be imported under node:test (`server-only`, `@/` aliases, lazy route
 * imports), so, like agent-labels.test.ts, this reads the registry SOURCE. It parses each one-line
 * `op({ ... })` entry into the fields agent-policy.ts works with and runs the REAL policy functions on
 * them. Editing an entry (dropping onlyKeys, lowering the tier, changing the route) fails here.
 */
type Parsed = PolicyOperation & { forbiddenKeys?: string[]; onlyKeys?: string[]; schemaName?: string };

function list(src: string, key: string): string[] | undefined {
  const m = src.match(new RegExp(`${key}: \\[([^\\]]*)\\]`));
  if (!m) return undefined;
  return [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
}

function parseRegistry(): Parsed[] {
  const src = readFileSync(new URL('./agent-operations.ts', import.meta.url), 'utf8');
  return src
    .split('\n')
    .filter((line) => line.trimStart().startsWith("op({ id: '"))
    .map((line) => {
      const route = line.match(/route: '([^']+)'/)![1]!;
      return {
        id: line.match(/op\(\{ id: '([^']+)'/)![1]!,
        method: line.match(/method: '([A-Z]+)'/)![1] as Parsed['method'],
        route,
        tier: line.match(/tier: '([a-z]+)'/)![1] as Parsed['tier'],
        requiresId: route.includes(':id'),
        onlyKeys: list(line, 'onlyKeys'),
        forbiddenKeys: list(line, 'forbiddenKeys'),
        schemaName: line.match(/schema: ([A-Za-z]+)/)?.[1],
      };
    });
}

const registry = parseRegistry();
const byId = (id: string) => registry.find((o) => o.id === id);

test('registry parser still sees every entry (guards the tests below)', () => {
  assert.ok(registry.length >= 45, `parsed ${registry.length}`);
  assert.equal(new Set(registry.map((o) => o.id)).size, registry.length, 'duplicate operation ids');
});

test('reviews.reply: PATCH /reviews/:id, high tier, admin approval, body limited to admin_reply', () => {
  const o = byId('reviews.reply')!;
  assert.ok(o, 'reviews.reply is registered');
  assert.equal(o.method, 'PATCH');
  assert.equal(o.route, '/reviews/:id');
  assert.equal(o.tier, 'high');
  assert.equal(o.schemaName, 'reviewPatchSchema');
  assert.deepEqual(o.onlyKeys, ['admin_reply']);
  assert.deepEqual(o.forbiddenKeys, ['status', 'reason']);
  assert.equal(resolvePath(o, 'abc'), '/reviews/abc');
});

test('reviews.reply: validateBodyShape accepts a reply and refuses moderation or anything else', () => {
  const o = byId('reviews.reply')!;
  assert.equal(validateBodyShape(o, { admin_reply: 'ধন্যবাদ' }), null);
  assert.equal(validateBodyShape(o, { admin_reply: null }), null); // clearing a reply is allowed
  assert.match(validateBodyShape(o, { status: 'approved' })!, /not allowed/);
  assert.match(validateBodyShape(o, { admin_reply: 'x', status: 'rejected' })!, /not allowed/);
  assert.match(validateBodyShape(o, { admin_reply: 'x', reason: 'spam' })!, /not allowed/);
  assert.match(validateBodyShape(o, { admin_reply: 'x', rating: 1 })!, /accepts only/);
  assert.match(validateBodyShape(o, {})!, /accepts only/);
  assert.match(validateBodyShape(o, null)!, /JSON object/);
});

test('reviews.reply and blood_inventory.update never run without a human unless explicitly allowed', () => {
  for (const id of ['reviews.reply', 'blood_inventory.update']) {
    const o = byId(id)!;
    assert.equal(effectiveMode(o, undefined), 'approve', id); // default: waits for approval
    assert.equal(effectiveMode(o, 'deny'), 'deny', id);
  }
});

test('blood_inventory.update: POST /blood-inventory, high tier, no :id, the route schema', () => {
  const o = byId('blood_inventory.update')!;
  assert.ok(o, 'blood_inventory.update is registered');
  assert.equal(o.method, 'POST');
  assert.equal(o.route, '/blood-inventory');
  assert.equal(o.tier, 'high');
  assert.equal(o.requiresId, false);
  assert.equal(o.schemaName, 'inventorySchema');
  assert.equal(resolvePath(o, undefined), '/blood-inventory');
  assert.equal(validateBodyShape(o, { hospital_id: 'h', inventory: [] }), null); // shape only; zod checks the rest
});

test('no deletes or critical operations were added by accident', () => {
  assert.equal(byId('reviews.delete'), undefined);
  assert.equal(byId('blood_inventory.delete'), undefined);
  assert.equal(registry.filter((o) => o.id.startsWith('reviews.')).length, 1);
  assert.equal(registry.filter((o) => o.id.startsWith('blood_inventory.')).length, 1);
});

test('the review route and the registry share ONE schema module (a route file may not export it)', () => {
  const route = readFileSync(new URL('../app/api/admin/reviews/[id]/route.ts', import.meta.url), 'utf8');
  assert.match(route, /from '@\/lib\/validations\/reviews'/);
  assert.doesNotMatch(route, /^export const (schema|reviewPatchSchema)/m);
});

test('test_catalog.create: standard tier, POST /test-catalog, no :id, the shared create schema', () => {
  const o = byId('test_catalog.create')!;
  assert.ok(o, 'test_catalog.create is registered');
  assert.equal(o.method, 'POST');
  assert.equal(o.route, '/test-catalog');
  assert.equal(o.tier, 'standard');
  assert.equal(o.requiresId, false);
  assert.equal(o.schemaName, 'testCreateSchema');
  assert.equal(resolvePath(o, undefined), '/test-catalog');
  assert.equal(effectiveMode(o, undefined), 'approve'); // still waits for a human unless a grant allows it
  assert.equal(effectiveMode(o, 'deny'), 'deny');
});

test('test_catalog exposes create only: no update, retire or delete for agents', () => {
  assert.deepEqual(registry.filter((o) => o.id.startsWith('test_catalog.')).map((o) => o.id), ['test_catalog.create']);
});

test('notifications.update: high tier, PATCH /notifications/:id, `action` (publish_now/expire_now) is forbidden', () => {
  const o = byId('notifications.update')!;
  assert.ok(o, 'notifications.update is registered');
  assert.equal(o.method, 'PATCH');
  assert.equal(o.route, '/notifications/:id');
  assert.equal(o.tier, 'high');
  assert.equal(o.requiresId, true);
  assert.deepEqual(o.forbiddenKeys, ['action']);
  assert.equal(o.schemaName, 'notificationUpdateSchema');
  assert.equal(effectiveMode(o, undefined), 'approve');
});

test('notifications.retry_push: high tier, POST /notifications/:id/retry, no body schema', () => {
  const o = byId('notifications.retry_push')!;
  assert.ok(o, 'notifications.retry_push is registered');
  assert.equal(o.method, 'POST');
  assert.equal(o.route, '/notifications/:id/retry');
  assert.equal(o.tier, 'high');
  assert.equal(o.requiresId, true);
  assert.equal(resolvePath(o, '00000000-0000-4000-8000-000000000001'), '/notifications/00000000-0000-4000-8000-000000000001/retry');
});

test('chamber_photos is a read-only entity: no write operation exists for it', () => {
  assert.equal(registry.filter((o) => o.id.startsWith('chamber_photos.')).length, 0);
});
