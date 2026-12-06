import Link from 'next/link';
import Image from 'next/image';
import { Search, Siren } from 'lucide-react';
import { getT } from '@vytanexa/i18n/server';

/**
 * Compact home "care desk": one headline, one search bar and a one-tap 108
 * ambulance pill. Location and language live in the top bar, so this block
 * stays short and the real content (updates, services, doctors) starts on
 * the first screen. Red is reserved for emergency only.
 */
export async function HomeHero() {
  const t = await getT('home.hero');
  return (
    <section className="relative overflow-hidden rounded-b-[24px] bg-brand-700 px-4 pb-4 pt-3 text-white">
      <Image
        src="/brand/vytanexa-symbol.svg"
        alt=""
        width={160}
        height={160}
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-6 h-40 w-40 opacity-[0.09] brightness-0 invert"
      />
      <h1 className="relative text-balance text-[19px] font-bold leading-snug tracking-tight">{t('title')}</h1>

      <div className="relative mt-3 flex gap-2">
        <Link
          href="/search"
          className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg bg-white px-3.5 text-[14px] text-neutral-500 shadow-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-700"
        >
          <Search className="h-[18px] w-[18px] shrink-0 text-brand-600" aria-hidden />
          <span className="truncate">{t('searchHint')}</span>
        </Link>
        <a
          href="tel:108"
          aria-label={t('emergency')}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-emergency-600 px-3.5 text-[14px] font-bold text-white transition-colors hover:bg-emergency-600/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Siren className="h-[18px] w-[18px]" aria-hidden />
          108
        </a>
      </div>
    </section>
  );
}
