/**
 * Cross-tab "prompt lease" for the install ribbon: only one visible tab at a
 * time may show it. Pure helpers over an injectable Storage so they can be
 * unit-tested without a browser.
 */
export const PROMPT_LEASE_KEY = 'vytanexa_install_prompt_lease_v3';
export const LEASE_MS = 25_000;
export const LEASE_RENEW_MS = 5_000;

export interface PromptLease {
  token: string;
  expiresAt: number;
}

export type LeaseStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): LeaseStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // storage access can throw (privacy modes)
  }
}

export function parseLease(raw: string | null): PromptLease | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PromptLease>;
    if (typeof value.token !== 'string' || typeof value.expiresAt !== 'number') return null;
    return { token: value.token, expiresAt: value.expiresAt };
  } catch {
    return null;
  }
}

export function readLease(storage: LeaseStorage | null = defaultStorage()): PromptLease | null {
  try {
    return parseLease(storage?.getItem(PROMPT_LEASE_KEY) ?? null);
  } catch {
    return null;
  }
}

/** True when another tab holds a lease that has not expired yet. */
export function isHeldByOther(lease: PromptLease | null, token: string, now: number): boolean {
  return !!lease && lease.expiresAt > now && lease.token !== token;
}

/** Claim or renew the lease. Returns false when storage is unavailable. */
export function writeLease(
  token: string,
  now: number,
  storage: LeaseStorage | null = defaultStorage()
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(PROMPT_LEASE_KEY, JSON.stringify({ token, expiresAt: now + LEASE_MS }));
    return true;
  } catch {
    return false;
  }
}

/** Remove the lease, but only if this tab owns it. */
export function releaseLeaseIfOwned(token: string, storage: LeaseStorage | null = defaultStorage()): boolean {
  try {
    if (!storage || readLease(storage)?.token !== token) return false;
    storage.removeItem(PROMPT_LEASE_KEY);
    return true;
  } catch {
    return false;
  }
}
