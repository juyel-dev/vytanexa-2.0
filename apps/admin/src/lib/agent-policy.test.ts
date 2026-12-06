import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveMode, hashRequest, resolvePath, stableStringify, validateBodyShape, type PolicyOperation } from './agent-policy.ts';

const base: PolicyOperation = { id: 'x.update', method: 'PATCH', route: '/x/:id', tier: 'standard', requiresId: true };

test('stableStringify is key-order independent and drops undefined', () => {
  assert.equal(stableStringify({ b: 1, a: { d: 2, c: [3, { z: 1, y: 2 }] } }), stableStringify({ a: { c: [3, { y: 2, z: 1 }], d: 2 }, b: 1 }));
  assert.equal(stableStringify({ a: 1, b: undefined }), stableStringify({ a: 1 }));
  assert.notEqual(stableStringify({ a: [1, 2] }), stableStringify({ a: [2, 1] }));
});

test('hashRequest: same request same hash, any change differs', () => {
  const h = hashRequest('polls.create', undefined, { q: 'a', o: [1] });
  assert.equal(h, hashRequest('polls.create', undefined, { o: [1], q: 'a' }));
  assert.equal(h.length, 64);
  assert.notEqual(h, hashRequest('polls.create', undefined, { q: 'b', o: [1] }));
  assert.notEqual(h, hashRequest('polls.update', undefined, { q: 'a', o: [1] }));
  assert.notEqual(hashRequest('a.b', 'id1', {}), hashRequest('a.b', 'id2', {}));
});

test('effectiveMode: default approve, critical never allow, deny stays deny', () => {
  assert.equal(effectiveMode(base, undefined), 'approve');
  assert.equal(effectiveMode(base, 'allow'), 'allow');
  assert.equal(effectiveMode({ tier: 'high' }, 'allow'), 'allow');
  assert.equal(effectiveMode({ tier: 'critical' }, 'allow'), 'approve');
  assert.equal(effectiveMode({ tier: 'critical' }, undefined), 'approve');
  assert.equal(effectiveMode({ tier: 'critical' }, 'deny'), 'deny');
});

test('resolvePath substitutes id only when required', () => {
  assert.equal(resolvePath(base, 'abc'), '/x/abc');
  assert.equal(resolvePath({ requiresId: false, route: '/x' }, 'abc'), '/x');
});

test('validateBodyShape', () => {
  assert.equal(validateBodyShape(base, { a: 1 }), null);
  assert.match(validateBodyShape(base, null)!, /JSON object/);
  assert.match(validateBodyShape(base, [1])!, /JSON object/);
  assert.match(validateBodyShape(base, 'str')!, /JSON object/);
  const del = { ...base, method: 'DELETE' as const };
  assert.equal(validateBodyShape(del, undefined), null);
  assert.match(validateBodyShape(del, {})!, /no body/);
  const forb = { ...base, forbiddenKeys: ['verification_status'] };
  assert.match(validateBodyShape(forb, { name: 'a', verification_status: 'verified' })!, /verification_status/);
  const only = { ...base, onlyKeys: ['verification_status'] };
  assert.equal(validateBodyShape(only, { verification_status: 'verified' }), null);
  assert.match(validateBodyShape(only, { verification_status: 'verified', name: 'x' })!, /accepts only/);
  assert.match(validateBodyShape(only, {})!, /accepts only/);
});

test('validateBodyShape rejects unknown keys when allowedKeys is set', () => {
  const op = { ...base, allowedKeys: ['is_featured', 'slug'] };
  assert.equal(validateBodyShape(op, { is_featured: true }), null);
  assert.match(validateBodyShape(op, { is_featuredd: true })!, /Unknown field\(s\) for x\.update: is_featuredd/);
  // the hint never lists a forbidden key as allowed
  assert.doesNotMatch(validateBodyShape({ ...op, forbiddenKeys: ['slug'] }, { zzz: 1 })!, /Allowed:.*slug/);
  // forbidden keys keep their own, more specific message
  const both = { ...op, forbiddenKeys: ['slug'] };
  assert.match(validateBodyShape(both, { slug: 'a' })!, /not allowed/);
});
