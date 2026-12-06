'use client';

import Link from 'next/link';
import { ChevronLeft, MoreVertical, Share2 } from 'lucide-react';
import { useScrolled } from '@/hooks/useScrolled';

/**
 * Scroll-reactive top bar for detail pages (S02 Variant C): transparent over the
 * hero image/gradient at the top, turning solid white (with title) once the user
 * scrolls, so page content never shows through behind the floating buttons.
 */
export function ProfileTopBar({
  backHref,
  backLabel,
  title,
  onShare,
  shareLabel,
  onMore,
  moreLabel,
}: {
  backHref: string;
  backLabel?: string;
  title: string;
  onShare: () => void;
  shareLabel?: string;
  onMore: () => void;
  moreLabel?: string;
}) {
  const solid = useScrolled(120);
  const btn = `flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
    solid ? 'text-neutral-700 hover:bg-neutral-100' : 'bg-black/25 text-white'
  }`;

  return (
    <div
      className={`sticky top-0 z-topbar flex h-topbar items-center justify-between gap-2 px-2 transition-colors ${
        solid
          ? 'border-b border-neutral-100 bg-white shadow-sm'
          : 'bg-gradient-to-b from-black/40 to-transparent'
      }`}
    >
      <Link href={backHref} aria-label={backLabel} className={btn}>
        <ChevronLeft className="h-5 w-5" />
      </Link>
      <p
        aria-hidden={!solid}
        className={`min-w-0 flex-1 truncate text-center text-[15px] font-semibold text-neutral-900 transition-opacity ${
          solid ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {title}
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={onShare} aria-label={shareLabel} className={btn}>
          <Share2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={onMore} aria-label={moreLabel} className={btn}>
          <MoreVertical className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
