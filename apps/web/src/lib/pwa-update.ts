/**
 * Service-worker update lifecycle (S22 / issue #74), kept free of React and of
 * direct browser globals so it can be unit-tested with plain fakes.
 *
 * Contract (unchanged from the original PwaProvider):
 *  - a waiting worker is only ever activated on explicit user consent
 *    (`applyUpdate`); "Later" (`dismiss`) never activates it;
 *  - after the user consents, the page reloads exactly once when the new
 *    worker takes control.
 *
 * What this adds over the inline version:
 *  - every listener/timer we add is removed in `stop()`, including when
 *    `stop()` runs while registration is still in flight;
 *  - a dismissed prompt is offered again later: `@serwist/window` fires
 *    `waiting` once per worker (and stops watching `updatefound` after the
 *    first "external" update), so a pending worker is re-checked via
 *    `registration.waiting` on foreground / online / the hourly timer,
 *    after a snooze;
 *  - coming back online triggers an update check; checks never overlap;
 *  - "Update now" with nothing waiting (another tab already applied it)
 *    just reloads instead of doing nothing.
 */

export const UPDATE_CHECK_EVERY_MS = 60 * 60 * 1000;
/** How long a dismissed ("Later") prompt stays quiet before it may return. */
export const UPDATE_SNOOZE_MS = 60 * 60 * 1000;

type Listener = () => void;

interface EventSourceLike {
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
}

export interface RegistrationLike {
  readonly waiting: unknown | null;
  update(): Promise<unknown>;
}

/** The subset of `@serwist/window`'s `Serwist` this module relies on. */
export interface SerwistLike {
  addEventListener(type: 'waiting' | 'controlling', listener: Listener): void;
  removeEventListener?(type: 'waiting' | 'controlling', listener: Listener): void;
  register(): Promise<RegistrationLike | undefined>;
  messageSkipWaiting(): void;
}

export interface UpdateLifecycleOptions {
  createSerwist: () => Promise<SerwistLike>;
  setUpdateAvailable: (available: boolean) => void;
  reload?: () => void;
  doc?: EventSourceLike & { readonly visibilityState: string };
  win?: EventSourceLike;
  now?: () => number;
  checkEveryMs?: number;
  snoozeMs?: number;
}

export interface UpdateLifecycle {
  start(): Promise<void>;
  stop(): void;
  /** User chose "Update now". */
  applyUpdate(): void;
  /** User chose "Later". */
  dismiss(): void;
}

export function createUpdateLifecycle(o: UpdateLifecycleOptions): UpdateLifecycle {
  const now = o.now ?? Date.now;
  const checkEvery = o.checkEveryMs ?? UPDATE_CHECK_EVERY_MS;
  const snooze = o.snoozeMs ?? UPDATE_SNOOZE_MS;

  let sw: SerwistLike | undefined;
  let reg: RegistrationLike | undefined;
  let doc: UpdateLifecycleOptions['doc'];
  let win: UpdateLifecycleOptions['win'];
  let interval: ReturnType<typeof setInterval> | undefined;
  let checking: Promise<void> | null = null;
  let stopped = false;
  let promptVisible = false;
  let dismissedAt: number | null = null;
  let applying = false;
  let reloaded = false;

  const show = () => {
    if (stopped) return;
    promptVisible = true;
    dismissedAt = null;
    o.setUpdateAvailable(true);
  };

  /** Offer a still-pending worker again once the snooze has passed. */
  const reofferIfDue = () => {
    if (stopped || applying || promptVisible || !reg?.waiting) return;
    if (dismissedAt !== null && now() - dismissedAt < snooze) return;
    show();
  };

  /** One update check at a time; offline/failed checks are silent. */
  const check = (): Promise<void> => {
    if (stopped || !reg) return Promise.resolve();
    if (checking) return checking;
    let pending: Promise<unknown>;
    try {
      pending = Promise.resolve(reg.update());
    } catch {
      pending = Promise.resolve();
    }
    checking = pending
      .then(
        () => undefined,
        () => undefined,
      )
      .then(() => {
        checking = null;
        reofferIfDue();
      });
    return checking;
  };

  const doReload = () => {
    if (reloaded) return;
    reloaded = true;
    (o.reload ?? (() => window.location.reload()))();
  };

  const onWaiting = () => show();
  // Fires for any controller change (also other tabs / first install): only
  // reload when this tab asked for the update, and only once.
  const onControlling = () => {
    if (applying) doReload();
  };
  const onVisibility = () => {
    if (doc?.visibilityState !== 'visible') return;
    reofferIfDue();
    void check();
  };
  const onOnline = () => {
    reofferIfDue();
    void check();
  };

  const detachSerwist = () => {
    sw?.removeEventListener?.('waiting', onWaiting);
    sw?.removeEventListener?.('controlling', onControlling);
  };

  return {
    async start() {
      try {
        sw = await o.createSerwist();
      } catch {
        return;
      }
      if (stopped) return;
      sw.addEventListener('waiting', onWaiting);
      sw.addEventListener('controlling', onControlling);

      try {
        reg = await sw.register();
      } catch {
        /* registration failed (private mode, blocked): app still works online */
        detachSerwist();
        return;
      }
      // stop() may have run while registration was in flight: attach nothing.
      if (stopped || !reg) return;

      doc = o.doc ?? document;
      win = o.win ?? window;
      doc.addEventListener('visibilitychange', onVisibility);
      win.addEventListener('online', onOnline);
      interval = setInterval(() => void check(), checkEvery);
    },

    stop() {
      stopped = true;
      detachSerwist();
      doc?.removeEventListener('visibilitychange', onVisibility);
      win?.removeEventListener('online', onOnline);
      if (interval) clearInterval(interval);
      interval = undefined;
    },

    applyUpdate() {
      if (stopped) return;
      applying = true;
      if (sw && reg?.waiting) sw.messageSkipWaiting();
      // Nothing waiting: the new worker is already in charge (another tab
      // applied it). Reload to pick up the new version.
      else doReload();
    },

    dismiss() {
      promptVisible = false;
      dismissedAt = now();
      o.setUpdateAvailable(false);
    },
  };
}
