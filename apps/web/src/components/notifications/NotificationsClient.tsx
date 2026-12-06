'use client';

import { PushToggle } from '@/components/pwa/PushToggle';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, BellOff, CheckCheck, CircleCheck, Info, MessageCircle } from 'lucide-react';
import { formatRelativeTimeBn, useResolvedLocale } from '@/lib/i18n-client';
import { safeHref } from '@/lib/safe-url';
import { appendUnique, batches, cursorAfter } from '@/lib/notification-paging';
import { groupByDay } from '@/lib/notification-groups';
import {
  announceNotificationsChanged,
  forgetLocalRead,
  readLocalReadIds,
  rememberLocalRead,
} from '@/lib/notification-read-store';
import { useT } from '@vytanexa/i18n/client';

type Notification = {
  id: string;
  type: 'general' | 'emergency' | 'personal';
  title: string;
  body: string;
  target_url: string | null;
  created_at: string;
};

type Filter = 'all' | 'unread';
/** A read/unread change that could not be saved; kept so the retry button can repeat it. */
type FailedChange = { kind: 'read' | 'unread'; ids: string[] };

const TYPE_STYLE = {
  general: { Icon: Info, circle: 'bg-brand-50 text-brand-600' },
  emergency: { Icon: AlertTriangle, circle: 'bg-emergency-50 text-emergency-600' },
  personal: { Icon: MessageCircle, circle: 'bg-life-50 text-life-600' },
} as const;

/** POSTs JSON; true only for a 2xx response (network and server errors both count as failure). */
async function postOk(url: string, body: unknown): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Notifications Center — VYTANEXA-BLUEPRINT.md § S20. Read-state: signed-in users' reads live
 * in `notification_reads`; guests' in localStorage (lib/notification-read-store). Changes are
 * applied optimistically and restored with a retry prompt if saving fails. Tapping a
 * notification marks it read and opens its (validated) target; the check button toggles
 * read/unread without navigating.
 */
export function NotificationsClient({
  notifications: initialNotifications,
  initialHasMore,
  initialReadIds,
  isSignedIn,
}: {
  notifications: Notification[];
  initialHasMore: boolean;
  initialReadIds: string[];
  isSignedIn: boolean;
}) {
  const router = useRouter();
  const t = useT('notifications');
  const locale = useResolvedLocale();
  const [notifications, setNotifications] = useState(initialNotifications);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(new Set(initialReadIds));
  const [failed, setFailed] = useState<FailedChange | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    if (isSignedIn) return; // signed-in read-state already came from the server
    const stored = readLocalReadIds();
    setReadIds((prev) => new Set([...prev, ...stored]));
  }, [isSignedIn]);

  const setRead = (ids: string[], read: boolean) =>
    setReadIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (read ? next.add(id) : next.delete(id)));
      return next;
    });

  /** Applies a read/unread change optimistically, persists it, and rolls back what failed to save. */
  const applyChange = async (kind: 'read' | 'unread', ids: string[]) => {
    if (ids.length === 0) return;
    setRead(ids, kind === 'read');
    setFailed(null);

    if (!isSignedIn) {
      if (kind === 'read') rememberLocalRead(ids);
      else forgetLocalRead(ids);
      announceNotificationsChanged();
      return;
    }

    const notSaved: string[] = [];
    if (kind === 'read') {
      for (const batch of batches(ids)) {
        if (!(await postOk('/api/notifications/mark-all-read', { notificationIds: batch }))) notSaved.push(...batch);
      }
    } else {
      for (const id of ids) {
        if (!(await postOk('/api/notifications/mark-unread', { notificationId: id }))) notSaved.push(id);
      }
    }
    if (notSaved.length > 0) {
      setRead(notSaved, kind !== 'read'); // restore the previous state
      setFailed({ kind, ids: notSaved });
    }
    announceNotificationsChanged();
  };

  const handleTap = (n: Notification) => {
    if (!readIds.has(n.id)) void applyChange('read', [n.id]);
    // target_url is admin free text: only same-site paths / http(s) / tel / mailto.
    const href = safeHref(n.target_url);
    if (!href) return;
    if (href.startsWith('/')) router.push(href);
    else window.location.assign(href);
  };

  const toggleRead = (n: Notification) => void applyChange(readIds.has(n.id) ? 'unread' : 'read', [n.id]);
  const unreadIds = notifications.filter((n) => !readIds.has(n.id)).map((n) => n.id);
  const markAllRead = () => void applyChange('read', unreadIds);

  const loadMore = async () => {
    const cursor = cursorAfter(notifications);
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const qs = new URLSearchParams({ before: cursor.created_at, beforeId: cursor.id });
      const res = await fetch(`/api/notifications?${qs.toString()}`);
      if (!res.ok) throw new Error(`status ${res.status}`);
      const json = (await res.json()) as { items: Notification[]; hasMore: boolean };
      setNotifications((prev) => appendUnique(prev, json.items));
      setHasMore(json.hasMore);
    } catch {
      setLoadMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const visible = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !readIds.has(n.id)) : notifications),
    [filter, notifications, readIds]
  );
  const groups = useMemo(() => groupByDay(visible), [visible]);
  const groupLabel = { today: t('groupToday'), yesterday: t('groupYesterday'), earlier: t('groupEarlier') };

  return (
    <div className="pb-8">
      <PushToggle />

      {failed && (
        <div role="alert" className="flex items-center justify-between gap-3 bg-emergency-50 px-4 py-2.5 text-[13px] text-emergency-600">
          <span>{t('readSaveFailed')}</span>
          <button type="button" onClick={() => void applyChange(failed.kind, failed.ids)} className="shrink-0 font-semibold underline">
            {t('retry')}
          </button>
        </div>
      )}

      {notifications.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-neutral-100 px-4 py-2.5">
          <div role="tablist" aria-label={t('filterLabel')} className="flex gap-1.5">
            {(['all', 'unread'] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={`h-8 rounded-full px-3.5 text-[13px] font-semibold ${
                  filter === f ? 'bg-brand-600 text-white' : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {f === 'all' ? t('filterAll') : t('filterUnread', { count: unreadIds.length })}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={markAllRead}
            disabled={unreadIds.length === 0}
            className="flex items-center gap-1 text-[13px] font-semibold text-brand-600 disabled:text-neutral-300"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {t('markAllRead')}
          </button>
        </div>
      )}

      {notifications.length === 0 ? (
        <div className="flex flex-col items-center px-8 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-neutral-100 text-neutral-400">
            <BellOff className="h-7 w-7" aria-hidden="true" />
          </span>
          <p className="mt-4 text-[15px] font-semibold text-neutral-800">{t('emptyState')}</p>
          <p className="mt-1 text-[13px] text-neutral-500">{t('emptyHint')}</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center px-8 py-14 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-life-50 text-life-600">
            <CircleCheck className="h-7 w-7" aria-hidden="true" />
          </span>
          <p className="mt-4 text-[15px] font-semibold text-neutral-800">{t('allCaughtUp')}</p>
          <p className="mt-1 text-[13px] text-neutral-500">{t('allCaughtUpHint')}</p>
        </div>
      ) : (
        <div>
          {groups.map(({ group, items }) => (
            <section key={group} aria-label={groupLabel[group]}>
              <h2 className="bg-neutral-50 px-4 py-1.5 text-[12px] font-semibold text-neutral-500">{groupLabel[group]}</h2>
              <ul className="divide-y divide-neutral-100">
                {items.map((n) => {
                  const unread = !readIds.has(n.id);
                  const { Icon, circle } = TYPE_STYLE[n.type];
                  return (
                    <li key={n.id} className={`flex items-stretch ${unread ? 'bg-brand-50/50' : ''}`}>
                      <button
                        type="button"
                        onClick={() => handleTap(n)}
                        className="flex min-w-0 flex-1 items-start gap-3 py-3.5 pl-4 text-left"
                      >
                        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${circle}`}>
                          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />}
                            <span
                              className={`block truncate text-[14px] ${unread ? 'font-semibold text-neutral-900' : 'font-medium text-neutral-600'}`}
                            >
                              {n.title}
                            </span>
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-[13px] text-neutral-500">{n.body}</span>
                          <span className="mt-1 block text-[11px] text-neutral-400">
                            {formatRelativeTimeBn(n.created_at, locale)}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleRead(n)}
                        aria-label={unread ? t('markRead') : t('markUnread')}
                        title={unread ? t('markRead') : t('markUnread')}
                        className="flex w-12 shrink-0 items-center justify-center text-neutral-400 hover:text-brand-600"
                      >
                        <CircleCheck className={`h-5 w-5 ${unread ? '' : 'text-life-600'}`} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          {hasMore ? (
            <div className="flex flex-col items-center gap-2 py-5">
              {loadMoreFailed && (
                <p role="alert" className="text-[13px] text-emergency-600">
                  {t('loadMoreFailed')}
                </p>
              )}
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="h-10 rounded-full border border-neutral-200 px-6 text-[13px] font-semibold text-brand-600 disabled:text-neutral-300"
              >
                {loadingMore ? t('loadingMore') : loadMoreFailed ? t('retry') : t('loadMore')}
              </button>
            </div>
          ) : (
            <p className="py-6 text-center text-[13px] text-neutral-400">{t('noMoreNotifications')}</p>
          )}
        </div>
      )}
    </div>
  );
}
