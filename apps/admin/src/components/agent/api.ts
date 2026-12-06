/**
 * One place for the page's fetch calls: same-origin JSON, consistent error
 * shape, human-readable messages. Components never touch fetch() directly.
 */
import { copy } from './copy';

export type ApiOk<T> = { ok: true; status: number; data: T };
export type ApiErr = { ok: false; status: number; code: string | null; message: string };
export type ApiResult<T> = ApiOk<T> | ApiErr;

/** Server error codes (see agent-actions.ts) → sentences a person can act on. */
const MESSAGES: Record<string, string> = {
  target_changed: 'This record changed after the agent proposed the change. Refresh the page and review it again.',
  target_missing: 'The record this change targets no longer exists.',
  target_not_found: 'The record this change targets no longer exists.',
  already_decided: 'Someone already handled this proposal.',
  already_decided_or_expired: 'This proposal was already handled or has expired.',
  not_pending: 'This proposal is no longer waiting for a decision.',
  approver_role_too_low: 'Only a super admin can approve this.',
  token_no_longer_valid: 'The agent’s access was revoked or has expired, so this can’t be approved.',
  not_found: 'That proposal could not be found.',
  operation_denied: 'This action is blocked for that agent.',
  operation_removed: 'This action no longer exists.',
};

export function friendlyError(raw: unknown, status: number): { code: string | null; message: string } {
  if (typeof raw === 'string' && raw) {
    if (MESSAGES[raw]) return { code: raw, message: MESSAGES[raw]! };
    // Messages from our own routes are already sentences; bare codes get tidied.
    if (/\s/.test(raw)) return { code: null, message: raw };
    return { code: raw, message: raw.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) };
  }
  return { code: null, message: `Request failed (HTTP ${status})` };
}

export async function agentFetch<T extends Record<string, unknown> = Record<string, unknown>>(
  url: string,
  method: 'POST' | 'PUT' | 'PATCH',
  body?: unknown
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const { code, message } = friendlyError(json.error, res.status);
      return { ok: false, status: res.status, code, message };
    }
    return { ok: true, status: res.status, data: json as T };
  } catch {
    return { ok: false, status: 0, code: 'network', message: copy.common.networkError };
  }
}
