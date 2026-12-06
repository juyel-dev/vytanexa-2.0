'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { useUiStore } from '@/stores/ui-store';
import {
  GuidePromptController,
  type ActiveGuide,
  type ShowResult,
} from '@/lib/guide-prompt-controller';
import {
  createGuideHistoryStore,
  type GuidePromptRequest,
  type StorageLike,
} from '@/lib/guide-prompt-policy';

/**
 * General Guide Prompt System: a short, text-only, non-interactive hint that
 * any client feature can request. One guide at a time (a different id replaces
 * the current one, the same id never restarts its timer), dismissed on route
 * change, and cleaned up on unmount. It is independent of the PWA install
 * ribbon: it never reads install state, cooldowns or leases.
 *
 * Call `showGuidePrompt` from events, timers or effects that run after mount.
 */
interface GuidePromptApi {
  showGuidePrompt: (request: GuidePromptRequest) => ShowResult;
}

const NOOP_API: GuidePromptApi = { showGuidePrompt: () => 'invalid' };
const GuidePromptContext = createContext<GuidePromptApi>(NOOP_API);

/** Safe to call anywhere; outside the provider it does nothing. */
export function useGuidePrompt(): GuidePromptApi {
  return useContext(GuidePromptContext);
}

function localStore(): StorageLike | null {
  return typeof window === 'undefined' ? null : window.localStorage;
}
function sessionStore(): StorageLike | null {
  return typeof window === 'undefined' ? null : window.sessionStorage;
}

export function GuidePromptProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const updateAvailable = useUiStore((s) => s.updateAvailable);
  const [active, setActive] = useState<ActiveGuide | null>(null);
  const controllerRef = useRef<GuidePromptController | null>(null);
  const updateAvailableRef = useRef(updateAvailable);
  updateAvailableRef.current = updateAvailable;

  useEffect(() => {
    const controller = new GuidePromptController({
      store: createGuideHistoryStore(localStore, sessionStore),
      now: () => Date.now(),
      setTimer: (callback, ms) => window.setTimeout(callback, ms),
      clearTimer: (handle) => window.clearTimeout(handle as number),
      onChange: setActive,
    });
    controllerRef.current = controller;
    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  // Stale contextual guidance must not follow the user to an unrelated page.
  useEffect(() => {
    controllerRef.current?.dismiss();
  }, [pathname]);

  const showGuidePrompt = useCallback((request: GuidePromptRequest): ShowResult => {
    // The service-worker update banner owns the bottom edge; don't compete with it.
    if (updateAvailableRef.current) return 'suppressed';
    return controllerRef.current?.show(request) ?? 'invalid';
  }, []);

  const api = useMemo<GuidePromptApi>(() => ({ showGuidePrompt }), [showGuidePrompt]);

  return (
    <GuidePromptContext.Provider value={api}>
      {children}
      <GuidePromptHost active={active} pathname={pathname} />
    </GuidePromptContext.Provider>
  );
}

const GAP_PX = 8;

/**
 * Fixed, non-interactive layer. The live region stays mounted (and empty) so a
 * newly inserted message is announced once, politely, without moving focus.
 */
function GuidePromptHost({ active, pathname }: { active: ActiveGuide | null; pathname: string }) {
  const [bottom, setBottom] = useState<number | null>(null);
  const [entered, setEntered] = useState(false);

  // Sit just above the real fixed bottom chrome (BottomNav, or a detail page's
  // sticky action bar) when there is one; otherwise above the safe area.
  useEffect(() => {
    if (!active) {
      setBottom(null);
      return;
    }
    let observed: HTMLElement | null = null;
    let observer: ResizeObserver | null = null;
    const measure = () => {
      const surface = document.querySelector<HTMLElement>('[data-install-bottom-surface]');
      if (surface !== observed) {
        observer?.disconnect();
        observed = surface;
        if (observed) observer?.observe(observed);
      }
      const top = observed?.getBoundingClientRect().top;
      const next =
        top === undefined || !Number.isFinite(top)
          ? null
          : Math.max(0, window.innerHeight - top) + GAP_PX;
      setBottom((previous) => (previous === next ? previous : next));
    };
    if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(measure);
    measure();
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [active, pathname]);

  useEffect(() => {
    if (!active) {
      setEntered(false);
      return;
    }
    setEntered(false);
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(frame);
  }, [active]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed left-1/2 z-fab w-full max-w-[480px] -translate-x-1/2 px-4"
      style={{
        bottom: bottom === null ? `calc(env(safe-area-inset-bottom, 0px) + ${GAP_PX}px)` : `${bottom}px`,
      }}
    >
      {active && (
        <p
          key={active.id}
          className={
            'mx-auto w-fit max-w-full rounded-xl bg-neutral-900 px-4 py-2.5 text-center text-[13px] font-medium leading-snug text-white shadow-lg ' +
            'transition-[opacity,transform] duration-200 motion-reduce:transition-none ' +
            (entered ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0 motion-reduce:translate-y-0 motion-reduce:opacity-100')
          }
        >
          {active.message}
        </p>
      )}
    </div>
  );
}
