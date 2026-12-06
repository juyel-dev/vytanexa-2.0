/** Delivery report and retry rules for an announcement's Web Push (pure, no I/O). */

/** A device is retried at most this many times in total. */
export const MAX_ATTEMPTS = 3;
/** Minimum gap between two retries of the same announcement. */
export const RETRY_COOLDOWN_MS = 5 * 60_000;

export type DeliveryRow = { status: string; n: number; retryable: number };

export type DeliveryReport = {
  sent: number;
  failed: number;
  skipped: number; // not attempted (time budget ran out)
  removed: number; // expired endpoint, device removed
  retryable: number; // failed/skipped devices that still have attempts left
  /** Everyone the push was meant for, excluding users who switched the category off. */
  targeted: number;
};

export function summarize(rows: readonly DeliveryRow[]): DeliveryReport {
  const by = (s: string) => rows.filter((r) => r.status === s).reduce((a, r) => a + Number(r.n), 0);
  const sent = by('sent');
  const failed = by('failed');
  const skipped = by('skipped');
  const removed = by('removed');
  const retryable = rows.reduce((a, r) => a + Number(r.retryable), 0);
  return { sent, failed, skipped, removed, retryable, targeted: sent + failed + skipped + removed };
}

export type RetryDecision = { ok: true } | { ok: false; reason: 'not_sent' | 'nothing_to_retry' | 'cooldown'; waitMs?: number };

export function canRetry(
  report: DeliveryReport,
  pushDispatchedAt: string | null,
  lastRetryAt: string | null,
  now: Date = new Date()
): RetryDecision {
  if (!pushDispatchedAt) return { ok: false, reason: 'not_sent' };
  if (report.retryable <= 0) return { ok: false, reason: 'nothing_to_retry' };
  if (lastRetryAt) {
    const wait = new Date(lastRetryAt).getTime() + RETRY_COOLDOWN_MS - now.getTime();
    if (wait > 0) return { ok: false, reason: 'cooldown', waitMs: wait };
  }
  return { ok: true };
}

/** Short, secret-free description of a failed send, safe to store and show. */
export function describeSendError(err: unknown): string {
  const status = (err as { statusCode?: number })?.statusCode;
  const msg = err instanceof Error ? err.message : '';
  const text = status ? `HTTP ${status}` : msg || 'send failed';
  return text.replace(/https?:\/\/\S+/g, '[url]').slice(0, 120);
}
