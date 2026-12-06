import {
  initialNudgeState,
  markInstalled,
  parseNudgeState,
  recordExplicitDecline,
  recordInstallInterest as applyInstallInterest,
  type NudgeState,
} from './install-nudge';

export const INSTALL_NUDGE_STORAGE_KEY = 'vytanexa_install_nudge_v3';
const LEGACY_STATE_KEY = 'vytanexa_install_nudge_v2';
const LEGACY_DISMISS_KEY = 'vytanexa_pwa_banner_dismissed';

export function readInstallNudgeState(): NudgeState {
  try {
    const current = localStorage.getItem(INSTALL_NUDGE_STORAGE_KEY);
    if (current) return parseNudgeState(current) ?? initialNudgeState();

    const legacy = localStorage.getItem(LEGACY_STATE_KEY);
    if (legacy) return parseNudgeState(legacy) ?? initialNudgeState();

    if (localStorage.getItem(LEGACY_DISMISS_KEY)) {
      // The previous banner used one permanent-dismiss flag for several
      // outcomes. Treat it as an ignored impression rather than inventing
      // three explicit declines for users whose intent is unknown.
      return {
        ...initialNudgeState(),
        ignoredImpressions: 1,
        lastIgnoredAt: Date.now(),
      };
    }
  } catch {
    // Storage may be disabled; fail closed and do not nag.
  }
  return initialNudgeState();
}

export function writeInstallNudgeState(state: NudgeState): void {
  try {
    localStorage.setItem(INSTALL_NUDGE_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new Event('vytanexa:install-nudge-state'));
  } catch {
    // Storage unavailable: the prompt engine remains inactive.
  }
}

function updateState(update: (state: NudgeState) => NudgeState): NudgeState {
  const next = update(readInstallNudgeState());
  writeInstallNudgeState(next);
  return next;
}

export function recordInstallExplicitDecline(now = Date.now()): NudgeState {
  return updateState((state) => recordExplicitDecline(state, now));
}

export function recordInstallInterest(now = Date.now()): NudgeState {
  return updateState((state) => applyInstallInterest(state, now));
}

export function recordInstallSuccess(): NudgeState {
  return updateState(markInstalled);
}
