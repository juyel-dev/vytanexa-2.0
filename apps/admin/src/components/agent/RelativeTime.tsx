'use client';

import { formatDate, formatDateTime, relativeTime, timeUntil } from '@/lib/agent-format';

/**
 * Times are rendered in the viewer's own time zone, so server and client text
 * can legitimately differ; suppressHydrationWarning keeps React quiet about it.
 */
export function RelativeTime({ iso, mode = 'ago' }: { iso: string; mode?: 'ago' | 'until' }) {
  return (
    <time dateTime={iso} title={formatDateTime(iso)} suppressHydrationWarning>
      {mode === 'until' ? timeUntil(iso) : relativeTime(iso)}
    </time>
  );
}

export function DateText({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={formatDateTime(iso)} suppressHydrationWarning>
      {formatDate(iso)}
    </time>
  );
}
