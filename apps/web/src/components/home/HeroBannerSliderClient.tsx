'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Image from 'next/image';

type Ad = {
  id: string;
  image_url: string;
  target_url: string;
  sponsor_name: string;
};

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const AUTOPLAY_MS = 4500;

/**
 * Hero Banner Slider (interactive part) — VYTANEXA-BLUEPRINT.md § S04 SEC-02,
 * issue #79: infinite, centered "peek" carousel.
 *
 * - The active slide is centered at 88% of the track; the previous and next
 *   slides peek ~6% on each side (slides are 88% wide, centered via
 *   scroll-snap-align: center, so first and last align exactly like the rest).
 * - Circular: the list is rendered three times ([clones][real][clones]) and,
 *   whenever scrolling settles in a clone copy, the track jumps (instantly,
 *   with snapping suspended) to the identical slide in the middle copy.
 * - Swipe, autoplay (4.5s) and the pagination dots all derive from one value:
 *   the slide whose center is closest to the track center.
 */
export function HeroBannerSliderClient({ ads }: { ads: Ad[] }) {
  const n = ads.length;
  const looping = n > 1;
  const items = looping ? [...ads, ...ads, ...ads] : ads;

  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const isInteracting = useRef(false);
  const virtualIndex = useRef(n); // index into `items`; starts on the first real slide
  const settleTimer = useRef<ReturnType<typeof setTimeout>>();

  /** Scroll position that centers child `i` in the track. */
  const centerOffset = useCallback((i: number) => {
    const el = scrollRef.current;
    const child = el?.children[i] as HTMLElement | undefined;
    if (!el || !child) return null;
    return child.offsetLeft - (el.clientWidth - child.offsetWidth) / 2;
  }, []);

  /** Instant jump (no animation, snapping suspended for one frame). */
  const jumpTo = useCallback(
    (i: number) => {
      const el = scrollRef.current;
      const left = centerOffset(i);
      if (!el || left === null) return;
      el.style.scrollSnapType = 'none';
      el.scrollTo({ left, behavior: 'auto' });
      virtualIndex.current = i;
      requestAnimationFrame(() => {
        el.style.scrollSnapType = '';
      });
    },
    [centerOffset]
  );

  // Start centered on the first real slide, and re-center on resize.
  useIsoLayoutEffect(() => {
    if (!looping) return;
    jumpTo(virtualIndex.current);
    const onResize = () => jumpTo(virtualIndex.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [looping, jumpTo]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;

    // The active slide is the one whose center is closest to the track center.
    const trackCenter = el.scrollLeft + el.clientWidth / 2;
    let nearest = 0;
    let best = Number.POSITIVE_INFINITY;
    Array.from(el.children).forEach((child, i) => {
      const c = child as HTMLElement;
      const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - trackCenter);
      if (d < best) {
        best = d;
        nearest = i;
      }
    });
    virtualIndex.current = nearest;
    setActiveIndex(looping ? nearest % n : 0);

    if (!looping) return;
    // Once scrolling settles inside a clone copy, hop to the same slide in the middle copy.
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const v = virtualIndex.current;
      if (v < n || v >= 2 * n) jumpTo((v % n) + n);
    }, 120);
  };

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  // Autoplay follows the same loop: always advance to the next slide in the track.
  useEffect(() => {
    if (!looping) return;
    const interval = setInterval(() => {
      if (isInteracting.current || document.hidden) return;
      const next = virtualIndex.current + 1;
      const left = centerOffset(next);
      if (left === null) return;
      scrollRef.current?.scrollTo({ left, behavior: 'smooth' });
    }, AUTOPLAY_MS);
    return () => clearInterval(interval);
  }, [looping, centerOffset]);

  const handleAdClick = (adId: string) => {
    fetch('/api/analytics', {
      method: 'POST',
      body: JSON.stringify({ event_type: 'ad_click', entity_type: 'ads', entity_id: adId }),
    }).catch(() => {
      // Analytics failures should never block navigation — fire-and-forget.
    });
  };

  return (
    <div className="mt-3">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        onTouchStart={() => (isInteracting.current = true)}
        onTouchEnd={() => (isInteracting.current = false)}
        onPointerDown={() => (isInteracting.current = true)}
        onPointerUp={() => (isInteracting.current = false)}
        onMouseEnter={() => (isInteracting.current = true)}
        onMouseLeave={() => (isInteracting.current = false)}
        className={`relative flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          looping ? '' : 'px-4'
        }`}
      >
        {items.map((ad, i) => {
          const isClone = looping && (i < n || i >= 2 * n);
          return (
            <div
              key={`${Math.floor(i / n)}-${ad.id}`}
              aria-hidden={isClone || undefined}
              className={`shrink-0 snap-center px-1 ${looping ? 'w-[88%]' : 'w-full'}`}
            >
              <a
                href={ad.target_url}
                target="_blank"
                rel="noopener noreferrer sponsored"
                tabIndex={isClone ? -1 : undefined}
                onClick={() => handleAdClick(ad.id)}
                className="relative block aspect-[3/1] overflow-hidden rounded-xl shadow-card"
              >
                <Image
                  src={ad.image_url}
                  alt={isClone ? '' : ad.sponsor_name}
                  fill
                  sizes="88vw"
                  className="object-cover"
                  priority={i === (looping ? n : 0)}
                />
              </a>
            </div>
          );
        })}
      </div>

      {looping && (
        <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
          {ads.map((ad, i) => (
            <span
              key={ad.id}
              className={`h-1.5 rounded-full transition-all ${
                i === activeIndex ? 'w-5 bg-brand-600' : 'w-1.5 bg-neutral-300'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
