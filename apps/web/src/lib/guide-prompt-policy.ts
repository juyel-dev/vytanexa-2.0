/**
 * Pure policy helpers for the general Guide Prompt System (short, text-only,
 * non-interactive hints). No React, no DOM and no import from the PWA install
 * modules: this feature is deliberately independent of the install ribbon.
 * Storage is injected so everything can be unit-tested without a browser.
 */
export const GUIDE_LOCAL_KEY = 'vytanexa_guide_prompt_v1';
export const GUIDE_SESSION_KEY = 'vytanexa_guide_prompt_session_v1';

export const DEFAULT_DURATION_MS = 2_500;
export const MIN_DURATION_MS = 800;
export const MAX_DURATION_MS = 8_000;
export const MAX_ID_LENGTH = 64;
export const MAX_MESSAGE_LENGTH = 200;
export const MAX_COOLDOWN_MS = 365 * 24 * 60 * 60 * 1000;
/** Hard cap on persisted entries per storage so the keys cannot grow without limit. */
export const MAX_STORED_ENTRIES = 50;
/** A stored timestamp further in the future than this is treated as corrupt. */
const CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

export type RepeatPolicy = 'always' | 'once-per-session' | { cooldownMs: number };
export type NormalizedPolicy =
  | { kind: 'always' }
  | { kind: 'once-per-session' }
  | { kind: 'cooldown'; cooldownMs: number };

export interface GuidePromptRequest {
  id: string;
  /** Already-localized text supplied by the calling feature. */
  message: string;
  durationMs?: number;
  repeatPolicy?: RepeatPolicy;
}

export interface NormalizedGuideRequest {
  id: string;
  message: string;
  durationMs: number;
  policy: NormalizedPolicy;
}

export interface GuideHistory {
  /** Guide ids already shown in this browser session (once-per-session). */
  sessionIds: string[];
  /** [guide id, last shown epoch ms] for cooldown guides, oldest first. */
  shownAt: Array<[string, number]>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function normalizeDuration(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_DURATION_MS;
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(value)));
}

/** Unknown or invalid policies fall back to `always` (no persistence). */
export function normalizePolicy(value: unknown): NormalizedPolicy {
  if (value === 'once-per-session') return { kind: 'once-per-session' };
  if (typeof value === 'object' && value !== null && 'cooldownMs' in value) {
    const ms = (value as { cooldownMs: unknown }).cooldownMs;
    if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
      return { kind: 'cooldown', cooldownMs: Math.min(Math.round(ms), MAX_COOLDOWN_MS) };
    }
  }
  return { kind: 'always' };
}

/** Returns null for an unusable request (the caller shows nothing). */
export function normalizeRequest(input: unknown): NormalizedGuideRequest | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const message = typeof raw.message === 'string' ? raw.message.trim() : '';
  if (!id || id.length > MAX_ID_LENGTH || !message) return null;
  return {
    id,
    message: message.slice(0, MAX_MESSAGE_LENGTH),
    durationMs: normalizeDuration(raw.durationMs),
    policy: normalizePolicy(raw.repeatPolicy),
  };
}

function parseJson(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

export function parseSessionIds(raw: string | null | undefined): string[] {
  const data = parseJson(raw);
  if (!data || !Array.isArray(data.ids)) return [];
  const ids: string[] = [];
  for (const id of data.ids) if (validId(id) && !ids.includes(id)) ids.push(id);
  return ids.slice(-MAX_STORED_ENTRIES);
}

/** Drops malformed, future-dated and too-old entries, then bounds the list. */
export function parseShownAt(raw: string | null | undefined, now: number): Array<[string, number]> {
  const data = parseJson(raw);
  if (!data || !Array.isArray(data.e)) return [];
  const latest = new Map<string, number>();
  for (const entry of data.e) {
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const [id, at] = entry as [unknown, unknown];
    if (!validId(id) || typeof at !== 'number' || !Number.isFinite(at)) continue;
    if (at > now + CLOCK_SKEW_MS || now - at > MAX_COOLDOWN_MS) continue;
    if ((latest.get(id) ?? -Infinity) < at) latest.set(id, at);
  }
  return boundShownAt([...latest.entries()]);
}

function boundShownAt(entries: Array<[string, number]>): Array<[string, number]> {
  return entries.sort((a, b) => a[1] - b[1]).slice(-MAX_STORED_ENTRIES);
}

export function serializeSessionIds(ids: string[]): string {
  return JSON.stringify({ v: 1, ids: ids.slice(-MAX_STORED_ENTRIES) });
}

export function serializeShownAt(entries: Array<[string, number]>): string {
  return JSON.stringify({ v: 1, e: boundShownAt([...entries]) });
}

export function isGuideEligible(
  policy: NormalizedPolicy,
  id: string,
  history: GuideHistory,
  now: number
): boolean {
  if (policy.kind === 'always') return true;
  if (policy.kind === 'once-per-session') return !history.sessionIds.includes(id);
  const entry = history.shownAt.find(([entryId]) => entryId === id);
  if (!entry) return true;
  const elapsed = Math.max(0, now - entry[1]); // a future timestamp counts as "just shown"
  return elapsed >= policy.cooldownMs;
}

export function recordGuideShown(
  policy: NormalizedPolicy,
  id: string,
  history: GuideHistory,
  now: number
): GuideHistory {
  if (policy.kind === 'always') return history; // `always` keeps no history at all
  if (policy.kind === 'once-per-session') {
    const ids = history.sessionIds.filter((existing) => existing !== id);
    return { ...history, sessionIds: [...ids, id].slice(-MAX_STORED_ENTRIES) };
  }
  const others = history.shownAt.filter(([entryId]) => entryId !== id);
  return { ...history, shownAt: boundShownAt([...others, [id, now]]) };
}

export interface GuideHistoryStore {
  read(now: number): GuideHistory;
  record(policy: NormalizedPolicy, id: string, now: number): void;
}

/**
 * History store over two injectable storages (session + local). Reads and
 * writes never throw: when a storage is missing or throws (private mode,
 * quota, blocked cookies) the same data is kept in memory for the page's
 * lifetime, so persistence policies degrade instead of crashing the app.
 */
export function createGuideHistoryStore(
  getLocal: () => StorageLike | null,
  getSession: () => StorageLike | null
): GuideHistoryStore {
  let memory: GuideHistory = { sessionIds: [], shownAt: [] };

  const readRaw = (get: () => StorageLike | null, key: string): string | null => {
    try {
      return get()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const writeRaw = (get: () => StorageLike | null, key: string, value: string): void => {
    try {
      get()?.setItem(key, value);
    } catch {
      // Storage unavailable or full: memory still holds the entry.
    }
  };

  const read = (now: number): GuideHistory => {
    const stored = parseSessionIds(readRaw(getSession, GUIDE_SESSION_KEY));
    const sessionIds = [...stored];
    for (const id of memory.sessionIds) if (!sessionIds.includes(id)) sessionIds.push(id);

    const merged = new Map<string, number>(parseShownAt(readRaw(getLocal, GUIDE_LOCAL_KEY), now));
    for (const [id, at] of memory.shownAt) {
      if ((merged.get(id) ?? -Infinity) < at) merged.set(id, at);
    }
    return { sessionIds: sessionIds.slice(-MAX_STORED_ENTRIES), shownAt: boundShownAt([...merged.entries()]) };
  };

  return {
    read,
    record(policy, id, now) {
      if (policy.kind === 'always') return;
      memory = recordGuideShown(policy, id, read(now), now);
      if (policy.kind === 'once-per-session') {
        writeRaw(getSession, GUIDE_SESSION_KEY, serializeSessionIds(memory.sessionIds));
      } else {
        writeRaw(getLocal, GUIDE_LOCAL_KEY, serializeShownAt(memory.shownAt));
      }
    },
  };
}
