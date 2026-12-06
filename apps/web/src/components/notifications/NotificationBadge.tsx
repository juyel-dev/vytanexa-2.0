'use client';

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@vytanexa/i18n/client';
import { badgeLabel, unreadCount } from '@/lib/notification-groups';
import { NOTIFICATIONS_CHANGED_EVENT, readLocalReadIds } from '@/lib/notification-read-store';

type UnreadResponse = { signedIn: boolean; ids: string[] };

/**
 * Live unread count for the bell and the More-page row. Refreshes on mount, when the tab
 * regains focus and when the list marks something read. Renders nothing for 0 or on error
 * (a missing badge is better than a wrong one).
 */
export function NotificationBadge({ className = '' }: { className?: string }) {
  const t = useT('notifications');
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications/unread', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as UnreadResponse;
      const readIds = json.signedIn ? new Set<string>() : new Set(readLocalReadIds());
      setCount(unreadCount(json.ids, readIds));
    } catch {
      // offline or transient: keep the last known count
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onFocus);
    };
  }, [refresh]);

  const label = badgeLabel(count);
  if (!label) return null;
  return (
    <span
      role="status"
      aria-label={t('unreadAria', { count })}
      className={`flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-emergency-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white ${className}`}
    >
      {label}
    </span>
  );
}
