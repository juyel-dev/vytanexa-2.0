/**
 * Vytanexa Smart Install Engine V2.
 *
 * This module contains only deterministic state-machine logic. Browser storage,
 * cross-tab coordination and rendering live in the PWA components.
 *
 * Only coarse engagement counters are kept. No search terms, viewed health
 * topics, symptoms, or other health-related content belongs in this state.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

export const VISIT_GAP_MS = 30 * 60 * 1000;
export const ACTIVE_SECONDS_REQUIRED = 45;
export const MEANINGFUL_ROUTE_SECONDS = 8;
export const RIBBON_AUTO_HIDE_MS = 15_000;
export const CONFIRM_TOTAL_MS = 1_500;
export const IGNORE_COOLDOWN_MS = 7 * DAY_MS;

/** Only normal (main) app routes may show the install ribbon. Emergency,
 * authentication, SEO, API, and offline routes are intentionally excluded. */
const MAIN_APP_INSTALL_ROUTE_PREFIXES = [
  '/account', '/community', '/doctors', '/health', '/hospitals',
  '/more', '/notifications', '/search', '/settings', '/preferences', '/app-settings', '/symptoms',
] as const;

export function isInstallRibbonRoute(pathname: string): boolean {
  if (pathname === '/') return true;
  return MAIN_APP_INSTALL_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/** Distance from the viewport bottom to the ribbon's bottom edge. */
export function calculateInstallRibbonBottomOffset(
  viewportHeight: number,
  surfaceTop: number | null,
  gap = 8
): number | null {
  if (surfaceTop === null || !Number.isFinite(viewportHeight) ||
      !Number.isFinite(surfaceTop) || !Number.isFinite(gap)) return null;
  return Math.max(0, viewportHeight - surfaceTop) + Math.max(0, gap);
}
/** Ignored impressions back off gently: 7, 14, then 21 days (never a decline). */
export const IGNORE_COOLDOWN_DAYS = [7, 14, 21] as const;
export const EXPLICIT_COOLDOWN_DAYS = [7, 14, 30] as const;

/**
 * Screens where staying a few seconds means the user is actually using the
 * app (searching, reading a doctor, hospital, symptom or lab-test page).
 * Only the route shape is checked; no search text or health topic is stored.
 * Emergency routes are deliberately excluded.
 */
export function isMeaningfulRoute(pathname: string): boolean {
  return (
    pathname === '/search' ||
    pathname === '/doctors' ||
    pathname.startsWith('/doctors/') ||
    pathname === '/hospitals' ||
    pathname.startsWith('/hospitals/') ||
    pathname === '/symptoms' ||
    pathname.startsWith('/symptoms/') ||
    pathname.startsWith('/health/lab-tests') ||
    pathname.startsWith('/health/blood-services')
  );
}

export interface NudgeState {
  version: 3;
  currentVisitId: string | null;
  lastActivityAt: number | null;
  activeSeconds: number;
  meaningfulVisits: number;
  lastMeaningfulVisitId: string | null;
  explicitDeclines: number;
  lastExplicitDeclineAt: number | null;
  ignoredImpressions: number;
  lastIgnoredAt: number | null;
  installInterests: number;
  lastInstallInterestAt: number | null;
  lastInstallInterestVisitId: string | null;
  lastPromptAt: number | null;
  lastPromptVisitId: string | null;
  installed: boolean;
}

export const initialNudgeState = (): NudgeState => ({
  version: 3,
  currentVisitId: null,
  lastActivityAt: null,
  activeSeconds: 0,
  meaningfulVisits: 0,
  lastMeaningfulVisitId: null,
  explicitDeclines: 0,
  lastExplicitDeclineAt: null,
  ignoredImpressions: 0,
  lastIgnoredAt: null,
  installInterests: 0,
  lastInstallInterestAt: null,
  lastInstallInterestVisitId: null,
  lastPromptAt: null,
  lastPromptVisitId: null,
  installed: false,
});

export function beginVisit(s: NudgeState, visitId: string, now: number): NudgeState {
  return {
    ...s,
    currentVisitId: visitId,
    lastActivityAt: now,
    activeSeconds: 0,
  };
}

export function addActiveSecond(s: NudgeState, now: number): NudgeState {
  return { ...s, activeSeconds: s.activeSeconds + 1, lastActivityAt: now };
}

/** Record one coarse meaningful visit, at most once per visit ID. */
export function recordMeaningfulVisit(s: NudgeState, visitId: string): NudgeState {
  if (!visitId || s.lastMeaningfulVisitId === visitId) return s;
  return {
    ...s,
    meaningfulVisits: s.meaningfulVisits + 1,
    lastMeaningfulVisitId: visitId,
  };
}

export function recordPromptShown(s: NudgeState, visitId: string, now: number): NudgeState {
  return { ...s, lastPromptAt: now, lastPromptVisitId: visitId };
}

export function recordExplicitDecline(s: NudgeState, now: number): NudgeState {
  return {
    ...s,
    explicitDeclines: s.explicitDeclines + 1,
    lastExplicitDeclineAt: now,
  };
}

/** Ignoring a prompt is intentionally not an explicit decline. */
export function recordIgnoredImpression(s: NudgeState, now: number): NudgeState {
  return {
    ...s,
    ignoredImpressions: s.ignoredImpressions + 1,
    lastIgnoredAt: now,
  };
}

/** Opening iOS Add-to-Home-Screen guidance records interest, not a decline. */
export function recordInstallInterest(s: NudgeState, now: number): NudgeState {
  return {
    ...s,
    installInterests: s.installInterests + 1,
    lastInstallInterestAt: now,
    lastInstallInterestVisitId: s.currentVisitId,
  };
}

export function markInstalled(s: NudgeState): NudgeState {
  return { ...s, installed: true };
}

export function backoffMs(explicitDeclines: number): number {
  if (explicitDeclines <= 0) return 0;
  const index = Math.min(explicitDeclines - 1, EXPLICIT_COOLDOWN_DAYS.length - 1);
  return EXPLICIT_COOLDOWN_DAYS[index]! * DAY_MS;
}

export function ignoreBackoffMs(ignoredImpressions: number): number {
  if (ignoredImpressions <= 0) return 0;
  const index = Math.min(ignoredImpressions - 1, IGNORE_COOLDOWN_DAYS.length - 1);
  return IGNORE_COOLDOWN_DAYS[index]! * DAY_MS;
}

export function nextAllowedAt(s: NudgeState): number {
  const explicit = s.lastExplicitDeclineAt === null
    ? 0
    : s.lastExplicitDeclineAt + backoffMs(s.explicitDeclines);
  const ignored = s.lastIgnoredAt === null
    ? 0
    : s.lastIgnoredAt + ignoreBackoffMs(s.ignoredImpressions);
  return Math.max(explicit, ignored);
}

export function isDue(s: NudgeState, now: number, visitId: string): boolean {
  if (s.installed || !visitId || s.currentVisitId !== visitId) return false;
  if (s.meaningfulVisits < 2 || s.activeSeconds < ACTIVE_SECONDS_REQUIRED) return false;
  if (s.lastPromptVisitId === visitId) return false;
  if (s.lastInstallInterestVisitId === visitId) return false;
  return now >= nextAllowedAt(s);
}

/**
 * Parse current state and migrate the previous v2 schedule without carrying
 * forward the old "ignored == decline" mistake.
 */
export function parseNudgeState(raw: string | null): NudgeState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const isCount = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
    const isTime = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);

    if (value.version !== 3) {
      // V2 counted auto-hidden impressions as "Later", so its counter cannot
      // safely be migrated as explicit declines. Preserve the count as ignored
      // impressions and apply the separate, gentler ignore cooldown.
      const ignored = isCount(value.laters) ? Number(value.laters) : 0;
      const legacyTime = isTime(value.lastLaterAt) ? value.lastLaterAt as number | null : null;
      return {
        ...initialNudgeState(),
        ignoredImpressions: ignored,
        lastIgnoredAt: ignored > 0 ? (legacyTime ?? Date.now()) : null,
      };
    }

    if (
      !isCount(value.activeSeconds) ||
      !isCount(value.meaningfulVisits) ||
      !isCount(value.explicitDeclines) ||
      !isCount(value.ignoredImpressions) ||
      !isCount(value.installInterests) ||
      !isTime(value.lastActivityAt) ||
      !isTime(value.lastExplicitDeclineAt) ||
      !isTime(value.lastIgnoredAt) ||
      !isTime(value.lastInstallInterestAt) ||
      !isTime(value.lastPromptAt) ||
      !(value.currentVisitId === null || typeof value.currentVisitId === 'string') ||
      !(value.lastMeaningfulVisitId === null || typeof value.lastMeaningfulVisitId === 'string') ||
      !(value.lastInstallInterestVisitId === null || typeof value.lastInstallInterestVisitId === 'string') ||
      !(value.lastPromptVisitId === null || typeof value.lastPromptVisitId === 'string')
    ) return null;

    return {
      version: 3,
      currentVisitId: value.currentVisitId as string | null,
      lastActivityAt: value.lastActivityAt as number | null,
      activeSeconds: Number(value.activeSeconds),
      meaningfulVisits: Number(value.meaningfulVisits),
      lastMeaningfulVisitId: value.lastMeaningfulVisitId as string | null,
      explicitDeclines: Number(value.explicitDeclines),
      lastExplicitDeclineAt: value.lastExplicitDeclineAt as number | null,
      ignoredImpressions: Number(value.ignoredImpressions),
      lastIgnoredAt: value.lastIgnoredAt as number | null,
      installInterests: Number(value.installInterests),
      lastInstallInterestAt: value.lastInstallInterestAt as number | null,
      lastInstallInterestVisitId: value.lastInstallInterestVisitId as string | null,
      lastPromptAt: value.lastPromptAt as number | null,
      lastPromptVisitId: value.lastPromptVisitId as string | null,
      installed: value.installed === true,
    };
  } catch {
    return null;
  }
}
