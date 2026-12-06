'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Info, Megaphone, X } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { safeHref } from '@/lib/safe-url';

export type BannerItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  target_url: string | null;
};

const DISMISS_KEY = 'vytanexa_dismissed_banners';

function getDismissed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISS_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

/**
 * Slim "updates" strip — VYTANEXA-BLUEPRINT.md § S04 SEC-01.
 * All announcements share ONE compact, swipeable row instead of stacking
 * full cards, so they no longer push the page content below the fold.
 * Red is reserved for the emergency call buttons: an `emergency`-type
 * notice is shown as an amber "important notice", `general` as blue info.
 * Dismissed IDs persist in localStorage (unchanged behaviour).
 */
export function AnnouncementBannerClient({ banners }: { banners: BannerItem[] }) {
  const tc = useT('common');
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [active, setActive] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  // Read localStorage after mount to avoid a hydration mismatch.
  useEffect(() => {
    setDismissed(getDismissed());
  }, []);

  const visible = banners.filter((b) => !dismissed.has(b.id));
  if (visible.length === 0) return null;

  const dismiss = (id: string) => {
    const next = new Set(dismissed);
    next.add(id);
    setDismissed(next);
    setActive(0);
    try {
      const merged = new Set([...getDismissed(), ...next]);
      localStorage.setItem(DISMISS_KEY, JSON.stringify([...merged].slice(-100)));
    } catch {
      // storage full/blocked — banner just reappears next visit
    }
  };

  const onScroll = () => {
    const el = scroller.current;
    if (el && el.clientWidth) setActive(Math.round(el.scrollLeft / el.clientWidth));
  };

  return (
    <section data-home-announcement-banner className="px-4 pt-3" aria-label={tc('notifications')}>
      <div
        ref={scroller}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {visible.map((banner) => {
          const isNotice = banner.type === 'emergency';
          const href = safeHref(banner.target_url);
          const isExternal = !!href && /^https?:/i.test(href);
          const Icon = isNotice ? Megaphone : Info;
          const content = (
            <>
              <Icon
                aria-hidden="true"
                className={`h-5 w-5 shrink-0 ${isNotice ? 'text-[#b45309]' : 'text-brand-600'}`}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-neutral-900">{banner.title}</p>
                <p className="line-clamp-1 text-[12px] text-neutral-600">{banner.body}</p>
              </div>
            </>
          );
          return (
            <div
              key={banner.id}
              role={isNotice ? 'status' : undefined}
              className={`flex min-h-[56px] w-full shrink-0 snap-center items-center gap-1 rounded-xl border-l-4 pl-3 ${
                isNotice ? 'border-accent-500 bg-[#fffbeb]' : 'border-brand-600 bg-brand-50'
              }`}
            >
              {href ? (
                <Link
                  href={href}
                  target={isExternal ? '_blank' : undefined}
                  rel={isExternal ? 'noopener noreferrer' : undefined}
                  className="flex min-w-0 flex-1 items-center gap-2.5 py-2"
                >
                  {content}
                </Link>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2.5 py-2">{content}</div>
              )}
              <button
                type="button"
                onClick={() => dismiss(banner.id)}
                aria-label={tc('close')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
      {visible.length > 1 && (
        <div className="mt-1.5 flex justify-center gap-1.5" aria-hidden>
          {visible.map((b, i) => (
            <span
              key={b.id}
              className={`h-1.5 rounded-full transition-all ${i === active ? 'w-4 bg-brand-600' : 'w-1.5 bg-neutral-300'}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
