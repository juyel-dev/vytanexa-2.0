/**
 * Who may receive a push, given the user's saved notification preferences.
 *
 * Rules (documented policy):
 * - `emergency` is always delivered (safety broadcast, not switchable).
 * - `personal` is addressed to one user and is not gated by a category switch.
 * - `general` honours the user's `general` opt-out (`users.notification_prefs.general === false`).
 * - Guest devices (no user_id) have no saved preference and keep receiving `general`.
 */
export type PrefKey = 'general';

/** Preference switch that gates a notification type; null means the type is never gated. */
export function preferenceKeyFor(type: string): PrefKey | null {
  return type === 'general' ? 'general' : null;
}

/** True when a saved preference object explicitly turns `key` off (missing means on). */
export function isOptedOut(prefs: unknown, key: PrefKey): boolean {
  return typeof prefs === 'object' && prefs !== null && (prefs as Record<string, unknown>)[key] === false;
}

/** Drops subscriptions whose owner opted out; guest devices (user_id null) always stay. */
export function dropOptedOut<T extends { user_id: string | null }>(subs: T[], optedOutUserIds: ReadonlySet<string>): T[] {
  return subs.filter((s) => s.user_id === null || !optedOutUserIds.has(s.user_id));
}
