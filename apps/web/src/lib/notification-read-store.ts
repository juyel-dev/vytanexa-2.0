/**
 * Guests keep notification read-state in localStorage (signed-in users use the
 * notification_reads table). One module so the list and the badge agree.
 */
export const READ_STORAGE_KEY = 'vytanexa_read_notification_ids';
/** Fired on window whenever read-state changes, so badges can refresh. */
export const NOTIFICATIONS_CHANGED_EVENT = 'vytanexa:notifications-changed';
const MAX_REMEMBERED = 500;

export function readLocalReadIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(READ_STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return []; // unavailable or malformed: treat as nothing read
  }
}

function writeLocalReadIds(ids: string[]): void {
  try {
    localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(ids.slice(-MAX_REMEMBERED)));
  } catch {
    // private browsing etc.: read-state just won't persist, not a crash
  }
}

export function rememberLocalRead(ids: string[]): void {
  writeLocalReadIds([...new Set([...readLocalReadIds(), ...ids])]);
}

export function forgetLocalRead(ids: string[]): void {
  const drop = new Set(ids);
  writeLocalReadIds(readLocalReadIds().filter((id) => !drop.has(id)));
}

export function announceNotificationsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}
