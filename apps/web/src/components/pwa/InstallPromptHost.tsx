'use client';

import { createPortal } from 'react-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useT } from '@vytanexa/i18n/client';
import { useUiStore } from '@/stores/ui-store';
import { isStandalone } from '@/lib/pwa';
import {
  ACTIVE_SECONDS_REQUIRED,
  MEANINGFUL_ROUTE_SECONDS,
  RIBBON_AUTO_HIDE_MS,
  VISIT_GAP_MS,
  addActiveSecond,
  beginVisit,
  calculateInstallRibbonBottomOffset,
  isDue,
  isInstallRibbonRoute,
  isMeaningfulRoute,
  markInstalled,
  parseNudgeState,
  recordExplicitDecline,
  recordIgnoredImpression,
  recordMeaningfulVisit,
  recordPromptShown,
} from '@/lib/install-nudge';
import {
  INSTALL_NUDGE_STORAGE_KEY,
  readInstallNudgeState,
  recordInstallSuccess,
  writeInstallNudgeState,
} from '@/lib/install-nudge-storage';
import {
  LEASE_RENEW_MS,
  PROMPT_LEASE_KEY,
  isHeldByOther,
  readLease,
  releaseLeaseIfOwned,
  writeLease,
} from '@/lib/install-prompt-lease';
import { InstallStepsSheet } from './InstallStepsSheet';
import { InstallRibbon } from './InstallRibbon';
import { useGuidePrompt } from '@/components/guide/GuidePromptProvider';
import { useInstall } from './useInstall';

const CHANNEL_NAME = 'vytanexa-install-prompt-v3';
const QUIET_MS = 8_000;
/** The ribbon never auto-hides in under this once the user pauses on it. */
const MIN_RESUME_MS = 3_000;
type Phase = 'hidden' | 'entering' | 'visible' | 'leaving';
/** Shown for this long after Later, once the ribbon has retracted (general guide prompt). */
const LATER_GUIDE_MS = 1_800;

function makeId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}

function hasBlockingDialog(): boolean {
  return !!document.querySelector('[role="dialog"][aria-modal="true"], [role="dialog"]');
}

/**
 * `?install_debug=1` (kept for the tab session) skips the engagement and
 * cooldown gates so the ribbon can be checked on a real device. Browser
 * installability (`beforeinstallprompt`, or iOS) is still required, and
 * the ribbon still obeys every context rule (dialogs, forms, updates).
 */
function isInstallDebug(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get('install_debug') === '1') {
      sessionStorage.setItem('vytanexa_install_debug', '1');
    }
    return sessionStorage.getItem('vytanexa_install_debug') === '1';
  } catch {
    return false;
  }
}

function isFormFocused(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement &&
    (active.matches('input, textarea, select, [contenteditable="true"]'));
}

export function InstallPromptHost() {
  const t = useT('pwa.ribbon');
  const pathname = usePathname();
  const updateAvailable = useUiStore((s) => s.updateAvailable);
  const isInstalled = useUiStore((s) => s.isInstalled);
  const setInstallRibbonActive = useUiStore((s) => s.setInstallRibbonActive);
  const { canInstall, install, stepsOpen, closeSteps } = useInstall();
  const { showGuidePrompt } = useGuidePrompt();

  const [phase, setPhase] = useState<Phase>('hidden');
  const [paused, setPaused] = useState(false);
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null);
  const [bottomOffset, setBottomOffset] = useState<number | null>(null);

  const stateRef = useRef(readInstallNudgeState());
  const phaseRef = useRef<Phase>('hidden');
  const tabIdRef = useRef(makeId());
  const channelRef = useRef<BroadcastChannel | null>(null);
  const requestPendingRef = useRef(false);
  const activeRouteSecondsRef = useRef(0);
  const currentRouteRef = useRef(pathname);
  const lastPersistAtRef = useRef(0);
  const remainingMsRef = useRef(RIBBON_AUTO_HIDE_MS);
  /** Set by Later: show the guide only after the ribbon has fully retracted. */
  const guideAfterLeaveRef = useRef(false);
  // Read through refs so a changing `t`/`showGuidePrompt` identity never restarts the exit timer.
  const showGuideRef = useRef(showGuidePrompt);
  showGuideRef.current = showGuidePrompt;
  const reminderRef = useRef('');
  reminderRef.current = t('reminder');
  const userActiveUntilRef = useRef(0);
  const liveRef = useRef({ pathname, updateAvailable, isInstalled, canInstall, stepsOpen });
  liveRef.current = { pathname, updateAvailable, isInstalled, canInstall, stepsOpen };

  useEffect(() => {
    setPortalRoot(document.body);
  }, []);

  useEffect(() => {
    setInstallRibbonActive(phase !== 'hidden');
  }, [phase, setInstallRibbonActive]);

  useEffect(() => () => setInstallRibbonActive(false), [setInstallRibbonActive]);

  // Measure the actual fixed bottom bar on this route. Routes without one
  // fall back to the device safe-area inset in the fixed portal wrapper.
  useEffect(() => {
    if (phase === 'hidden') {
      setBottomOffset(null);
      return;
    }

    let observedSurface: HTMLElement | null = null;
    let resizeObserver: ResizeObserver | null = null;
    const measure = () => {
      const surface = document.querySelector<HTMLElement>('[data-install-bottom-surface]');
      if (surface !== observedSurface) {
        resizeObserver?.disconnect();
        observedSurface = surface;
        if (observedSurface) resizeObserver?.observe(observedSurface);
      }
      const top = observedSurface?.getBoundingClientRect().top ?? null;
      const next = calculateInstallRibbonBottomOffset(window.innerHeight, top);
      setBottomOffset((previous) => previous === next ? previous : next);
    };

    if (typeof ResizeObserver !== 'undefined') resizeObserver = new ResizeObserver(measure);
    measure();
    const frame = window.requestAnimationFrame(measure);
    const interval = window.setInterval(measure, 250);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(interval);
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      resizeObserver?.disconnect();
    };
  }, [phase, pathname]);

  const setPhaseSafe = useCallback((next: Phase) => {
    // A new ribbon cycle cancels a pending guide from an earlier Later.
    if (next === 'entering') guideAfterLeaveRef.current = false;
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const releaseLease = useCallback(() => {
    releaseLeaseIfOwned(tabIdRef.current);
    try {
      channelRef.current?.postMessage({ type: 'released', token: tabIdRef.current });
    } catch {
      // Channel unavailable: other tabs fall back to the lease expiry.
    }
  }, []);

  const writeState = useCallback((next: typeof stateRef.current) => {
    stateRef.current = next;
    writeInstallNudgeState(next);
    channelRef.current?.postMessage({ type: 'state-updated', token: tabIdRef.current });
  }, []);

  const suspendWithoutOutcome = useCallback(() => {
    const phaseNow = phaseRef.current;
    if (phaseNow === 'hidden' || phaseNow === 'leaving') return;
    const current = stateRef.current;
    if (current.currentVisitId && current.lastPromptVisitId === current.currentVisitId) {
      writeState({ ...current, lastPromptVisitId: null });
    }
    setPhaseSafe('leaving');
  }, [setPhaseSafe, writeState]);

  const recordIgnoredAndClose = useCallback(() => {
    if (phaseRef.current !== 'visible' && phaseRef.current !== 'entering') return;
    writeState(recordIgnoredImpression(stateRef.current, Date.now()));
    setPhaseSafe('leaving');
  }, [setPhaseSafe, writeState]);

  // Later: record the explicit decline exactly as before, then retract the
  // ribbon. The reminder is a separate guide prompt shown after the exit.
  const recordLaterAndLeave = useCallback(() => {
    if (phaseRef.current !== 'visible') return;
    writeState(recordExplicitDecline(stateRef.current, Date.now()));
    guideAfterLeaveRef.current = true;
    setPhaseSafe('leaving');
  }, [setPhaseSafe, writeState]);

  // Keep the engine active across the app so meaningful visits and active time
  // are counted on discovery screens; the actual automatic ribbon is shown on Home.
  useEffect(() => {
    if (isStandalone()) {
      writeState(markInstalled(readInstallNudgeState()));
      return;
    }

    const tabId = tabIdRef.current;
    let state = readInstallNudgeState();
    const now = Date.now();
    if (!state.currentVisitId || state.lastActivityAt === null || now - state.lastActivityAt > VISIT_GAP_MS) {
      state = beginVisit(state, makeId(), now);
    }

    const oldLease = readLease();
    if (
      oldLease &&
      oldLease.expiresAt <= now &&
      state.lastPromptAt !== null &&
      now - state.lastPromptAt < 2 * 60 * 1000
    ) {
      state = recordIgnoredImpression(state, now);
    }
    stateRef.current = state;
    writeInstallNudgeState(state);

    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = channel;
      channel.onmessage = (event: MessageEvent<{ type?: string; token?: string }>) => {
        if (event.data?.token === tabId) return;
        if (event.data?.type === 'prompt-shown') {
          const latest = readInstallNudgeState();
          stateRef.current = latest;
          if (phaseRef.current !== 'hidden') setPhaseSafe('hidden');
        } else if (event.data?.type === 'state-updated') {
          stateRef.current = readInstallNudgeState();
        }
      };
    }

    const syncNudgeState = () => {
      stateRef.current = readInstallNudgeState();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === INSTALL_NUDGE_STORAGE_KEY && event.newValue) {
        const next = parseNudgeState(event.newValue);
        if (next) {
          stateRef.current = next;
          if (next.lastPromptVisitId === next.currentVisitId && phaseRef.current !== 'hidden') {
            const lease = readLease();
            if (lease?.token !== tabId) setPhaseSafe('hidden');
          }
        }
      }
      if (event.key === PROMPT_LEASE_KEY) {
        const lease = readLease();
        if (isHeldByOther(lease, tabId, Date.now()) && phaseRef.current !== 'hidden') {
          setPhaseSafe('hidden');
        }
      }
    };

    const markUserInteraction = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('[data-install-ribbon]')) return;
      userActiveUntilRef.current = Date.now() + QUIET_MS;
      // A prompt already on screen should step aside as soon as the user
      // resumes interacting with the page; this is not a decline.
      if (phaseRef.current === 'visible' || phaseRef.current === 'entering') {
        suspendWithoutOutcome();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (phaseRef.current === 'visible' || phaseRef.current === 'entering') recordIgnoredAndClose();
        return;
      }
      const latest = readInstallNudgeState();
      const resumedAt = Date.now();
      if (latest.lastActivityAt === null || resumedAt - latest.lastActivityAt > VISIT_GAP_MS) {
        const next = beginVisit(latest, makeId(), resumedAt);
        writeState(next);
        activeRouteSecondsRef.current = 0;
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('vytanexa:install-nudge-state', syncNudgeState);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('pointerdown', markUserInteraction, true);
    document.addEventListener('keydown', markUserInteraction, true);
    document.addEventListener('input', markUserInteraction, true);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('vytanexa:install-nudge-state', syncNudgeState);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('pointerdown', markUserInteraction, true);
      document.removeEventListener('keydown', markUserInteraction, true);
      document.removeEventListener('input', markUserInteraction, true);
      channelRef.current?.close();
      channelRef.current = null;
      releaseLease();
    };
  }, [recordIgnoredAndClose, releaseLease, setPhaseSafe, suspendWithoutOutcome, writeState]);

  // Track coarse active time and one meaningful visit per discovery session.
  useEffect(() => {
    if (currentRouteRef.current !== pathname) {
      currentRouteRef.current = pathname;
      activeRouteSecondsRef.current = 0;
    }

    const tick = async () => {
      if (document.visibilityState !== 'visible') return;

      const now = Date.now();
      let state = stateRef.current;
      if (!state.currentVisitId || state.lastActivityAt === null || now - state.lastActivityAt > VISIT_GAP_MS) {
        state = beginVisit(state, makeId(), now);
        activeRouteSecondsRef.current = 0;
      }
      state = addActiveSecond(state, now);
      activeRouteSecondsRef.current += 1;

      if (isMeaningfulRoute(pathname) && activeRouteSecondsRef.current >= MEANINGFUL_ROUTE_SECONDS) {
        state = recordMeaningfulVisit(state, state.currentVisitId!);
      }

      stateRef.current = state;
      if (now - lastPersistAtRef.current >= 5_000) {
        writeInstallNudgeState(state);
        lastPersistAtRef.current = now;
      }

      if (!isInstallRibbonRoute(pathname) || !liveRef.current.canInstall || liveRef.current.isInstalled) return;
      if (phaseRef.current !== 'hidden' || requestPendingRef.current) return;
      if (liveRef.current.updateAvailable || liveRef.current.stepsOpen) return;
      if (hasBlockingDialog() || isFormFocused() || (!isInstallDebug() && now < userActiveUntilRef.current)) return;
      const debug = isInstallDebug();
      if (!debug && !isDue(state, now, state.currentVisitId!)) return;

      requestPendingRef.current = true;
      try {
        const existing = readLease();
        if (isHeldByOther(existing, tabIdRef.current, Date.now())) return;

        // A short stagger plus read-after-write avoids two visible tabs claiming
        // the same localStorage lease at the same moment.
        await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 60));
        const recheck = readLease();
        if (isHeldByOther(recheck, tabIdRef.current, Date.now())) return;

        if (!writeLease(tabIdRef.current, Date.now())) return; // storage unavailable: stay quiet
        await new Promise((resolve) => setTimeout(resolve, 80));
        if (readLease()?.token !== tabIdRef.current) return;

        const latest = readInstallNudgeState();
        if (
          !liveRef.current.canInstall ||
          liveRef.current.isInstalled ||
          liveRef.current.updateAvailable ||
          liveRef.current.stepsOpen ||
          hasBlockingDialog() ||
          isFormFocused() ||
          (!debug && !isDue(latest, Date.now(), latest.currentVisitId!))
        ) {
          releaseLease();
          return;
        }

        writeState(recordPromptShown(latest, latest.currentVisitId!, Date.now()));
        channelRef.current?.postMessage({ type: 'prompt-shown', token: tabIdRef.current });
        setPhaseSafe('entering');
      } catch {
        releaseLease();
      } finally {
        requestPendingRef.current = false;
      }
    };

    const timer = window.setInterval(() => void tick(), 1_000);
    return () => window.clearInterval(timer);
  }, [pathname, releaseLease, setPhaseSafe, writeState]);

  // While the ribbon is on screen (at most ~15 s) step aside if a dialog opens, an
  // update toast appears, a form field gets focus or we leave an eligible main route. A light
  // 250 ms check replaces a body-wide MutationObserver, which fired on every
  // DOM change of the whole app for the lifetime of the page.
  useEffect(() => {
    if (phase !== 'entering' && phase !== 'visible') return;
    const check = () => {
      const live = liveRef.current;
      if (!isInstallRibbonRoute(live.pathname) || live.updateAvailable || live.stepsOpen || hasBlockingDialog() || isFormFocused()) {
        suspendWithoutOutcome();
      }
    };
    const timer = window.setInterval(check, 250);
    document.addEventListener('focusin', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('focusin', check);
    };
  }, [phase, suspendWithoutOutcome]);

  // Animate the entrance before starting the full 15-second visible window.
  useEffect(() => {
    if (phase !== 'entering') return;
    const timer = window.setTimeout(() => setPhaseSafe('visible'), 430);
    return () => window.clearTimeout(timer);
  }, [phase, setPhaseSafe]);

  // Auto-hide after 15 s of visibility. Hovering or focusing the ribbon pauses the
  // countdown (WCAG 2.2.1 timing); on resume it continues with the time left.
  useEffect(() => {
    if (phase === 'entering') remainingMsRef.current = RIBBON_AUTO_HIDE_MS;
    if (phase === 'hidden' || phase === 'leaving') setPaused(false);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'visible' || paused) return;
    const startedAt = Date.now();
    const timer = window.setTimeout(recordIgnoredAndClose, remainingMsRef.current);
    return () => {
      window.clearTimeout(timer);
      remainingMsRef.current = Math.max(MIN_RESUME_MS, remainingMsRef.current - (Date.now() - startedAt));
    };
  }, [phase, paused, recordIgnoredAndClose]);

  useEffect(() => {
    if (phase !== 'leaving') return;
    const timer = window.setTimeout(() => {
      setPhaseSafe('hidden');
      releaseLease();
      // The ribbon is gone and its lease released: now show the general guide.
      if (guideAfterLeaveRef.current) {
        guideAfterLeaveRef.current = false;
        if (!isStandalone() && !liveRef.current.isInstalled) {
          showGuideRef.current({
            id: 'install-footer-more',
            message: reminderRef.current,
            durationMs: LATER_GUIDE_MS,
            repeatPolicy: 'always',
          });
        }
      }
    }, 340);
    return () => window.clearTimeout(timer);
  }, [phase, releaseLease, setPhaseSafe]);

  // Renew the tab lease while the ribbon is visible.
  useEffect(() => {
    if (phase === 'hidden' || phase === 'leaving') return;
    const timer = window.setInterval(() => {
      const lease = readLease();
      if (lease?.token !== tabIdRef.current) {
        setPhaseSafe('hidden');
        return;
      }
      if (!writeLease(tabIdRef.current, Date.now())) setPhaseSafe('hidden');
    }, LEASE_RENEW_MS);
    return () => window.clearInterval(timer);
  }, [phase, setPhaseSafe]);

  useEffect(() => {
    if (!isInstallRibbonRoute(pathname)) {
      // Leaving the main app (or entering Emergency) closes the ribbon without
      // treating navigation as an explicit decline.
      recordIgnoredAndClose();
      return;
    }
    if (updateAvailable || isInstalled || stepsOpen) suspendWithoutOutcome();
  }, [updateAvailable, isInstalled, stepsOpen, pathname, recordIgnoredAndClose, suspendWithoutOutcome]);

  const handleLater = () => recordLaterAndLeave();

  const handleInstall = async () => {
    setPhaseSafe('leaving');
    await install();
  };

  const isOpen = phase !== 'hidden';
  const ribbon = (
    <InstallRibbon
      title={t('title')}
      installLabel={t('install')}
      laterLabel={t('later')}
      onInstall={() => void handleInstall()}
      onLater={handleLater}
    />
  );

  const animatedRibbon = isOpen ? (
    <div
      data-install-ribbon
      className={
        'mx-auto w-full max-w-[480px] ' +
        (phase === 'leaving'
          ? 'motion-safe:animate-ribbon-retract'
          : phase === 'entering'
            ? 'motion-safe:animate-ribbon-drop'
            : '')
      }
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
      role="region"
      aria-label={t('title')}
    >
      {ribbon}
    </div>
  ) : null;

  const portalContent =
    portalRoot && isOpen && isInstallRibbonRoute(pathname) ? (
      <div
        className="pointer-events-none fixed left-1/2 z-fab w-full max-w-[480px] -translate-x-1/2"
        style={{
          bottom: bottomOffset === null
            ? 'calc(env(safe-area-inset-bottom, 0px) + 8px)'
            : `${bottomOffset}px`,
        }}
      >
        <div className="pointer-events-auto">{animatedRibbon}</div>
      </div>
    ) : null;

  return (
    <>
      {portalRoot && portalContent ? createPortal(portalContent, portalRoot) : null}
      <InstallStepsSheet open={stepsOpen} onClose={closeSteps} />
    </>
  );
}
