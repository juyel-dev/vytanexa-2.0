import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GuidePromptController, type ActiveGuide } from './guide-prompt-controller.ts';
import { createGuideHistoryStore, type StorageLike } from './guide-prompt-policy.ts';

/** Fake clock + timers so expiry and cleanup are deterministic. */
function setup(storage?: StorageLike) {
  let now = 1_800_000_000_000;
  let nextHandle = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const changes: Array<ActiveGuide | null> = [];
  const controller = new GuidePromptController({
    store: createGuideHistoryStore(() => storage ?? null, () => storage ?? null),
    now: () => now,
    setTimer: (fn, ms) => {
      const handle = nextHandle++;
      timers.set(handle, { at: now + ms, fn });
      return handle;
    },
    clearTimer: (handle) => void timers.delete(handle as number),
    onChange: (active) => void changes.push(active),
  });
  const advance = (ms: number) => {
    now += ms;
    for (const [handle, timer] of [...timers]) {
      if (timer.at <= now && timers.delete(handle)) timer.fn();
    }
  };
  return { controller, timers, changes, advance, tick: (ms: number) => void (now += ms) };
}

const req = (id: string, extra: Record<string, unknown> = {}) => ({ id, message: `msg ${id}`, durationMs: 1800, ...extra });

test('shows one guide and expires it at its duration', () => {
  const { controller, changes, advance, timers } = setup();
  assert.equal(controller.show(req('a')), 'shown');
  assert.deepEqual(changes, [{ id: 'a', message: 'msg a' }]);
  advance(1799);
  assert.equal(controller.activeId, 'a');
  advance(1);
  assert.equal(controller.activeId, null);
  assert.equal(changes.at(-1), null);
  assert.equal(timers.size, 0);
});

test('same-id duplicate neither resets nor extends the timer', () => {
  const { controller, changes, advance } = setup();
  controller.show(req('a'));
  advance(1000);
  assert.equal(controller.show(req('a', { durationMs: 8000 })), 'duplicate');
  assert.equal(changes.length, 1);
  advance(800); // 1800 since the FIRST show
  assert.equal(controller.activeId, null);
});

test('a different id replaces the current guide (no queue) and cancels the old timer', () => {
  const { controller, changes, advance, timers } = setup();
  controller.show(req('a'));
  advance(500);
  assert.equal(controller.show(req('b')), 'replaced');
  assert.equal(timers.size, 1);
  assert.equal(controller.activeId, 'b');
  advance(1300); // t=1800: a's old deadline passes with no effect on b
  assert.equal(controller.activeId, 'b');
  advance(499);
  assert.equal(controller.activeId, 'b');
  advance(1); // t=2300: b's own deadline (500 + 1800)
  assert.equal(controller.activeId, null);
  assert.deepEqual(changes.map((c) => c?.id ?? null), ['a', 'b', null]);
});

test('after expiry the same id can show again (always policy)', () => {
  const { controller, advance } = setup();
  controller.show(req('a'));
  advance(1800);
  assert.equal(controller.show(req('a')), 'shown');
});

test('dismiss (route change) clears the guide and its timer; no stale prompt later', () => {
  const { controller, changes, advance, timers } = setup();
  controller.show(req('a'));
  controller.dismiss();
  assert.equal(controller.activeId, null);
  assert.equal(timers.size, 0);
  advance(5000);
  assert.deepEqual(changes.map((c) => c?.id ?? null), ['a', null]);
  controller.dismiss(); // idempotent
  assert.equal(changes.length, 2);
});

test('destroy (unmount) clears timers and never calls back or shows again', () => {
  const { controller, changes, advance, timers } = setup();
  controller.show(req('a'));
  controller.destroy();
  assert.equal(timers.size, 0);
  advance(5000);
  assert.equal(changes.length, 1);
  assert.equal(controller.show(req('b')), 'invalid');
});

test('once-per-session and cooldown are independent per id and block repeats', () => {
  const storage = new Map<string, string>();
  const s: StorageLike = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => void storage.set(k, v) };
  const { controller, advance, tick } = setup(s);
  assert.equal(controller.show(req('once', { repeatPolicy: 'once-per-session' })), 'shown');
  advance(1800);
  assert.equal(controller.show(req('once', { repeatPolicy: 'once-per-session' })), 'suppressed');
  assert.equal(controller.show(req('cool', { repeatPolicy: { cooldownMs: 60_000 } })), 'shown');
  advance(1800);
  assert.equal(controller.show(req('cool', { repeatPolicy: { cooldownMs: 60_000 } })), 'suppressed');
  tick(60_000);
  assert.equal(controller.show(req('cool', { repeatPolicy: { cooldownMs: 60_000 } })), 'shown');
});

test('suppressed guides leave the current guide untouched', () => {
  const { controller, changes } = setup();
  controller.show(req('once', { repeatPolicy: 'once-per-session' }));
  controller.dismiss();
  controller.show(req('other'));
  assert.equal(controller.show(req('once', { repeatPolicy: 'once-per-session' })), 'suppressed');
  assert.equal(controller.activeId, 'other');
  assert.equal(changes.length, 3);
});

test('storage failure: always works; persistence policies do not crash', () => {
  const broken: StorageLike = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  const { controller, advance } = setup(broken);
  assert.equal(controller.show(req('a')), 'shown');
  advance(1800);
  assert.equal(controller.show(req('b', { repeatPolicy: 'once-per-session' })), 'shown');
  advance(1800);
  assert.equal(controller.show(req('b', { repeatPolicy: 'once-per-session' })), 'suppressed');
});

test('invalid requests are ignored without touching the active guide', () => {
  const { controller, changes } = setup();
  controller.show(req('a'));
  assert.equal(controller.show({ id: '', message: 'x' }), 'invalid');
  assert.equal(controller.show(undefined), 'invalid');
  assert.equal(controller.activeId, 'a');
  assert.equal(changes.length, 1);
});

test('install isolation: guide modules never reference install state or modules', () => {
  const files = [
    '../lib/guide-prompt-policy.ts',
    '../lib/guide-prompt-controller.ts',
    '../components/guide/GuidePromptProvider.tsx',
  ];
  const forbidden = [
    'install-nudge',
    'install-prompt-lease',
    'useInstall',
    'vytanexa_install',
    'installRibbonActive',
    'recordExplicitDecline',
  ];
  for (const file of files) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    for (const word of forbidden) {
      assert.equal(source.includes(word), false, `${file} must not reference "${word}"`);
    }
  }
});

test('guide storage keys do not collide with install keys', async () => {
  const { GUIDE_LOCAL_KEY, GUIDE_SESSION_KEY } = await import('./guide-prompt-policy.ts');
  assert.equal(GUIDE_LOCAL_KEY.includes('install'), false);
  assert.equal(GUIDE_SESSION_KEY.includes('install'), false);
});
