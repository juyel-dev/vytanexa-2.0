import {
  isGuideEligible,
  normalizeRequest,
  type GuideHistoryStore,
} from './guide-prompt-policy.ts';

/**
 * Framework-free lifecycle for the single visible guide: duplicate and
 * replacement rules, expiry timer and cleanup. The React provider only wires
 * this to state, which keeps the behaviour unit-testable with fake timers.
 * Independent of the PWA install modules.
 */
export interface ActiveGuide {
  id: string;
  message: string;
}

export type ShowResult = 'shown' | 'replaced' | 'duplicate' | 'suppressed' | 'invalid';

export interface GuideControllerDeps {
  store: GuideHistoryStore;
  now: () => number;
  setTimer: (callback: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  onChange: (active: ActiveGuide | null) => void;
}

export class GuidePromptController {
  private deps: GuideControllerDeps;
  private active: ActiveGuide | null = null;
  private timer: unknown = null;
  private destroyed = false;

  constructor(deps: GuideControllerDeps) {
    this.deps = deps;
  }

  get activeId(): string | null {
    return this.active?.id ?? null;
  }

  show(input: unknown): ShowResult {
    if (this.destroyed) return 'invalid';
    const request = normalizeRequest(input);
    if (!request) return 'invalid';
    // Same id while visible: never restart or extend its timer.
    if (this.active?.id === request.id) return 'duplicate';

    const now = this.deps.now();
    if (!isGuideEligible(request.policy, request.id, this.deps.store.read(now), now)) {
      return 'suppressed';
    }
    this.deps.store.record(request.policy, request.id, now);

    const replaced = this.active !== null;
    this.cancelTimer();
    this.active = { id: request.id, message: request.message };
    const handle = this.deps.setTimer(() => {
      if (this.timer === handle) this.dismiss();
    }, request.durationMs);
    this.timer = handle;
    this.deps.onChange(this.active);
    return replaced ? 'replaced' : 'shown';
  }

  /** Route change, or expiry. No-op when nothing is visible. */
  dismiss(): void {
    if (!this.active) return;
    this.cancelTimer();
    this.active = null;
    if (!this.destroyed) this.deps.onChange(null);
  }

  /** Provider unmount: stop the timer and never call back again. */
  destroy(): void {
    this.destroyed = true;
    this.cancelTimer();
    this.active = null;
  }

  private cancelTimer(): void {
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
  }
}
