import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DURATION_MS,
  GUIDE_LOCAL_KEY,
  GUIDE_SESSION_KEY,
  MAX_COOLDOWN_MS,
  MAX_DURATION_MS,
  MAX_STORED_ENTRIES,
  MIN_DURATION_MS,
  createGuideHistoryStore,
  isGuideEligible,
  normalizeDuration,
  normalizePolicy,
  normalizeRequest,
  parseSessionIds,
  parseShownAt,
  recordGuideShown,
  type GuideHistory,
  type StorageLike,
} from './guide-prompt-policy.ts';

const NOW = 1_800_000_000_000;
const empty: GuideHistory = { sessionIds: [], shownAt: [] };

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}
const throwing: StorageLike = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
};

test('duration: default, clamp and invalid values', () => {
  assert.equal(normalizeDuration(undefined), DEFAULT_DURATION_MS);
  assert.equal(normalizeDuration(NaN), DEFAULT_DURATION_MS);
  assert.equal(normalizeDuration('2000'), DEFAULT_DURATION_MS);
  assert.equal(normalizeDuration(1800), 1800);
  assert.equal(normalizeDuration(1), MIN_DURATION_MS);
  assert.equal(normalizeDuration(10 ** 9), MAX_DURATION_MS);
});

test('policy: default and invalid inputs fall back to always', () => {
  assert.deepEqual(normalizePolicy(undefined), { kind: 'always' });
  assert.deepEqual(normalizePolicy('nope'), { kind: 'always' });
  assert.deepEqual(normalizePolicy({ cooldownMs: -5 }), { kind: 'always' });
  assert.deepEqual(normalizePolicy({ cooldownMs: Infinity }), { kind: 'always' });
  assert.deepEqual(normalizePolicy('once-per-session'), { kind: 'once-per-session' });
  assert.deepEqual(normalizePolicy({ cooldownMs: 1000 }), { kind: 'cooldown', cooldownMs: 1000 });
  assert.deepEqual(normalizePolicy({ cooldownMs: 10 ** 15 }), { kind: 'cooldown', cooldownMs: MAX_COOLDOWN_MS });
});

test('request: validates id and message, trims and bounds', () => {
  assert.equal(normalizeRequest(null), null);
  assert.equal(normalizeRequest({ id: '', message: 'x' }), null);
  assert.equal(normalizeRequest({ id: 'a', message: '   ' }), null);
  assert.equal(normalizeRequest({ id: 'a'.repeat(65), message: 'x' }), null);
  assert.equal(normalizeRequest({ id: 5, message: 'x' }), null);
  const ok = normalizeRequest({ id: ' a ', message: ' hi ', durationMs: 1800 });
  assert.deepEqual(ok, { id: 'a', message: 'hi', durationMs: 1800, policy: { kind: 'always' } });
  assert.equal(normalizeRequest({ id: 'a', message: 'm'.repeat(500) })?.message.length, 200);
});

test('always: never blocked and never recorded', () => {
  const policy = normalizePolicy('always');
  assert.equal(isGuideEligible(policy, 'g', empty, NOW), true);
  assert.equal(recordGuideShown(policy, 'g', empty, NOW), empty);
});

test('once-per-session: blocked after being shown, independent per id', () => {
  const policy = normalizePolicy('once-per-session');
  const after = recordGuideShown(policy, 'a', empty, NOW);
  assert.equal(isGuideEligible(policy, 'a', after, NOW), false);
  assert.equal(isGuideEligible(policy, 'b', after, NOW), true);
});

test('cooldown: exact boundary and per-id independence', () => {
  const policy = normalizePolicy({ cooldownMs: 10_000 });
  const after = recordGuideShown(policy, 'a', empty, NOW);
  assert.equal(isGuideEligible(policy, 'a', after, NOW + 9_999), false);
  assert.equal(isGuideEligible(policy, 'a', after, NOW + 10_000), true);
  assert.equal(isGuideEligible(policy, 'b', after, NOW + 1), true);
});

test('cooldown: a future-dated entry counts as just shown, not as eligible', () => {
  const policy = normalizePolicy({ cooldownMs: 10_000 });
  const history: GuideHistory = { sessionIds: [], shownAt: [['a', NOW + 5_000]] };
  assert.equal(isGuideEligible(policy, 'a', history, NOW), false);
});

test('parse: corrupt, future, old and duplicate stored data is dropped or bounded', () => {
  assert.deepEqual(parseSessionIds('{not json'), []);
  assert.deepEqual(parseSessionIds(null), []);
  assert.deepEqual(parseShownAt('[]', NOW), []);
  const day = 24 * 60 * 60 * 1000;
  const raw = JSON.stringify({
    v: 1,
    e: [
      ['ok', NOW - 1000],
      ['future', NOW + 10 * day],
      ['old', NOW - MAX_COOLDOWN_MS - day],
      ['bad', 'x'],
      ['ok', NOW - 500],
      [42, NOW],
    ],
  });
  assert.deepEqual(parseShownAt(raw, NOW), [['ok', NOW - 500]]);
});

test('storage is bounded: entries are pruned to the newest MAX_STORED_ENTRIES', () => {
  const local = memoryStorage();
  const session = memoryStorage();
  const store = createGuideHistoryStore(() => local, () => session);
  for (let i = 0; i < MAX_STORED_ENTRIES + 30; i++) {
    store.record({ kind: 'cooldown', cooldownMs: 1000 }, `c${i}`, NOW + i);
    store.record({ kind: 'once-per-session' }, `s${i}`, NOW + i);
  }
  const shown = JSON.parse(local.data.get(GUIDE_LOCAL_KEY)!).e as Array<[string, number]>;
  const ids = JSON.parse(session.data.get(GUIDE_SESSION_KEY)!).ids as string[];
  assert.equal(shown.length, MAX_STORED_ENTRIES);
  assert.equal(ids.length, MAX_STORED_ENTRIES);
  assert.equal(shown.at(-1)?.[0], `c${MAX_STORED_ENTRIES + 29}`);
  assert.equal(ids.includes('s0'), false);
});

test('store persists cooldown/session data across instances (page reload)', () => {
  const local = memoryStorage();
  const session = memoryStorage();
  const first = createGuideHistoryStore(() => local, () => session);
  first.record({ kind: 'cooldown', cooldownMs: 1000 }, 'a', NOW);
  first.record({ kind: 'once-per-session' }, 'b', NOW);
  const second = createGuideHistoryStore(() => local, () => session).read(NOW + 10);
  assert.deepEqual(second.shownAt, [['a', NOW]]);
  assert.deepEqual(second.sessionIds, ['b']);
});

test('always writes nothing to storage', () => {
  const local = memoryStorage();
  const session = memoryStorage();
  createGuideHistoryStore(() => local, () => session).record({ kind: 'always' }, 'a', NOW);
  assert.equal(local.data.size, 0);
  assert.equal(session.data.size, 0);
});

test('storage failure: reads and writes never throw, memory keeps the policy working', () => {
  const store = createGuideHistoryStore(() => throwing, () => throwing);
  assert.doesNotThrow(() => store.record({ kind: 'cooldown', cooldownMs: 1000 }, 'a', NOW));
  assert.doesNotThrow(() => store.record({ kind: 'once-per-session' }, 'b', NOW));
  const history = store.read(NOW + 1);
  assert.equal(isGuideEligible({ kind: 'cooldown', cooldownMs: 1000 }, 'a', history, NOW + 1), false);
  assert.equal(isGuideEligible({ kind: 'once-per-session' }, 'b', history, NOW + 1), false);
});

test('storage getter that throws or returns null (no storage) is safe', () => {
  const throwingGetter = createGuideHistoryStore(() => { throw new Error('SecurityError'); }, () => null);
  assert.doesNotThrow(() => throwingGetter.record({ kind: 'once-per-session' }, 'a', NOW));
  assert.deepEqual(throwingGetter.read(NOW).sessionIds, ['a']);
});
