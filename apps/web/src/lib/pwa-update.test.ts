import { test, mock, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  createUpdateLifecycle,
  UPDATE_CHECK_EVERY_MS,
  UPDATE_SNOOZE_MS,
  type RegistrationLike,
  type SerwistLike,
} from './pwa-update.ts';

class Target {
  private map = new Map<string, Set<() => void>>();
  addEventListener(type: string, l: () => void) {
    if (!this.map.has(type)) this.map.set(type, new Set());
    this.map.get(type)!.add(l);
  }
  removeEventListener(type: string, l: () => void) {
    this.map.get(type)?.delete(l);
  }
  emit(type: string) {
    for (const l of [...(this.map.get(type) ?? [])]) l();
  }
  count() {
    let n = 0;
    for (const s of this.map.values()) n += s.size;
    return n;
  }
}

const flush = () => new Promise<void>((r) => setImmediate(r));

function world(opts: { waiting?: boolean; deferRegister?: boolean; registerFails?: boolean } = {}) {
  const swEvents = new Target();
  const doc = Object.assign(new Target(), { visibilityState: 'visible' });
  const win = new Target();
  let t = 0;
  const reg = {
    waiting: (opts.waiting ? {} : null) as unknown | null,
    update: mock.fn(async (): Promise<void> => {}),
  };
  const skip = mock.fn(() => {
    if (reg.waiting) {
      reg.waiting = null;
      swEvents.emit('controlling');
    }
  });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const serwist: SerwistLike = {
    addEventListener: (type, l) => swEvents.addEventListener(type, l),
    removeEventListener: (type, l) => swEvents.removeEventListener(type, l),
    register: async () => {
      if (opts.deferRegister) await gate;
      if (opts.registerFails) throw new Error('blocked');
      return reg as RegistrationLike;
    },
    // Like the real thing: only messages a *waiting* worker; it then takes control.
    messageSkipWaiting: () => skip(),
  };
  const setUpdateAvailable = mock.fn((_v: boolean) => {});
  const reload = mock.fn(() => {});
  const lc = createUpdateLifecycle({
    createSerwist: async () => serwist,
    setUpdateAvailable,
    reload,
    doc,
    win,
    now: () => t,
  });
  return {
    lc, swEvents, doc, win, reg, skip, setUpdateAvailable, reload, release,
    advance: (ms: number) => (t += ms),
    shown: () => setUpdateAvailable.mock.calls.map((c) => c.arguments[0]),
  };
}

// Fake interval for every test: a real setInterval would keep the runner alive.
beforeEach(() => mock.timers.enable({ apis: ['setInterval'] }));
afterEach(() => mock.timers.reset());

test('a waiting worker becomes an update prompt', async () => {
  const w = world();
  await w.lc.start();
  w.swEvents.emit('waiting');
  assert.deepEqual(w.shown(), [true]);
});

test('"Later" neither activates the worker nor reloads, and the prompt returns after the snooze', async () => {
  const w = world({ waiting: true });
  await w.lc.start();
  w.swEvents.emit('waiting');
  w.lc.dismiss();
  assert.deepEqual(w.shown(), [true, false]);

  // Foreground within the snooze: stays quiet.
  w.advance(UPDATE_SNOOZE_MS - 1);
  w.doc.emit('visibilitychange');
  await flush();
  assert.deepEqual(w.shown(), [true, false]);

  // Foreground after the snooze: offered again, still not activated.
  w.advance(1);
  w.doc.emit('visibilitychange');
  await flush();
  assert.deepEqual(w.shown(), [true, false, true]);
  assert.equal(w.skip.mock.callCount(), 0);
  assert.equal(w.reload.mock.callCount(), 0);
});

test('a worker that appears without a waiting event (serwist stops watching after the first external update) is still offered', async () => {
  const w = world();
  await w.lc.start();
  w.reg.update.mock.mockImplementation(async () => {
    w.reg.waiting = {};
  });
  w.doc.emit('visibilitychange');
  await flush();
  assert.deepEqual(w.shown(), [true]);
});

test('"Update now" sends skip-waiting and reloads exactly once', async () => {
  const w = world({ waiting: true });
  await w.lc.start();
  w.swEvents.emit('waiting');
  w.lc.applyUpdate();
  assert.equal(w.skip.mock.callCount(), 1);
  assert.equal(w.reload.mock.callCount(), 1);
  w.swEvents.emit('controlling'); // repeated controllerchange
  w.swEvents.emit('controlling');
  assert.equal(w.reload.mock.callCount(), 1);
});

test('a controller change nobody asked for (first install, another tab) does not reload', async () => {
  const w = world();
  await w.lc.start();
  w.swEvents.emit('controlling');
  assert.equal(w.reload.mock.callCount(), 0);
});

test('"Update now" with nothing waiting reloads once instead of hanging', async () => {
  const w = world();
  await w.lc.start();
  w.lc.applyUpdate();
  w.lc.applyUpdate();
  assert.equal(w.reload.mock.callCount(), 1);
  assert.equal(w.skip.mock.callCount(), 0);
});

test('going online checks for an update; overlapping checks collapse into one', async () => {
  const w = world();
  let finish!: () => void;
  w.reg.update.mock.mockImplementation(() => new Promise<void>((r) => (finish = r)));
  await w.lc.start();

  w.win.emit('online');
  w.doc.emit('visibilitychange');
  w.win.emit('online');
  assert.equal(w.reg.update.mock.callCount(), 1);

  finish();
  await flush();
  w.win.emit('online');
  assert.equal(w.reg.update.mock.callCount(), 2);
});

test('a failed (offline) update check is swallowed and does not block the next one', async () => {
  const w = world();
  w.reg.update.mock.mockImplementationOnce(async () => {
    throw new TypeError('Failed to fetch');
  });
  await w.lc.start();
  w.win.emit('online');
  await flush();
  w.win.emit('online');
  assert.equal(w.reg.update.mock.callCount(), 2);
});

test('the hourly timer checks for updates', async () => {
  const w = world();
  await w.lc.start();
  mock.timers.tick(UPDATE_CHECK_EVERY_MS);
  assert.equal(w.reg.update.mock.callCount(), 1);
});

test('stop() removes every listener and the timer', async () => {
  const w = world();
  await w.lc.start();
  assert.equal(w.doc.count(), 1);
  assert.equal(w.win.count(), 1);
  assert.equal(w.swEvents.count(), 2);

  w.lc.stop();
  assert.equal(w.doc.count(), 0);
  assert.equal(w.win.count(), 0);
  assert.equal(w.swEvents.count(), 0);
  mock.timers.tick(UPDATE_CHECK_EVERY_MS * 3);
  assert.equal(w.reg.update.mock.callCount(), 0);
});

test('stop() during an in-flight registration leaves no listeners or timers behind', async () => {
  const w = world({ deferRegister: true });
  const started = w.lc.start();
  await flush();
  w.lc.stop(); // e.g. effect cleanup / Strict Mode replay
  w.release();
  await started;

  assert.equal(w.doc.count(), 0);
  assert.equal(w.win.count(), 0);
  assert.equal(w.swEvents.count(), 0);
  mock.timers.tick(UPDATE_CHECK_EVERY_MS * 3);
  assert.equal(w.reg.update.mock.callCount(), 0);
});

test('effect replay (start, stop, start on the same page) leaves exactly one set of listeners and one prompt', async () => {
  const swEvents = new Target();
  const doc = Object.assign(new Target(), { visibilityState: 'visible' });
  const win = new Target();
  const reg = { waiting: null, update: async () => {} };
  const serwist: SerwistLike = {
    addEventListener: (t, l) => swEvents.addEventListener(t, l),
    removeEventListener: (t, l) => swEvents.removeEventListener(t, l),
    register: async () => reg,
    messageSkipWaiting: () => {},
  };
  const setUpdateAvailable = mock.fn((_v: boolean) => {});
  const make = () =>
    createUpdateLifecycle({ createSerwist: async () => serwist, setUpdateAvailable, reload: () => {}, doc, win });

  const first = make();
  await first.start();
  first.stop();
  const second = make();
  await second.start();

  assert.equal(doc.count(), 1);
  assert.equal(win.count(), 1);
  assert.equal(swEvents.count(), 2);
  swEvents.emit('waiting');
  assert.equal(setUpdateAvailable.mock.callCount(), 1);
  second.stop();
});

test('a failed registration is silent and attaches nothing', async () => {
  const w = world({ registerFails: true });
  await w.lc.start();
  assert.equal(w.doc.count(), 0);
  assert.equal(w.win.count(), 0);
  assert.equal(w.swEvents.count(), 0);
});
