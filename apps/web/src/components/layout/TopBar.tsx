'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Bell, ChevronLeft } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { useLogoUrl } from './LogoContext';
import { AccountButton } from './AccountButton';
import { LocationChip } from './LocationChip';
import { LanguageToggle } from './LanguageToggle';
import { NotificationBadge } from '@/components/notifications/NotificationBadge';

/**
 * Top App Bar — VYTANEXA-BLUEPRINT.md § S02 § 2.2
 * Only Variant A (Home) and Variant B (List/Section) implemented in
 * this pass — Variant C (scroll-reactive detail), D (search input),
 * and E (modal/sheet) get built alongside the screens that need them
 * (S07 Doctor Profile, S05 Search) rather than speculatively now.
 */

export function TopBarHome() {
  const logoUrl = useLogoUrl();
  const t = useT();
  return (
    <header className="sticky top-0 z-topbar flex h-topbar items-center gap-2 border-b border-neutral-100 bg-white pl-4 pr-1 shadow-sm">
      <div className="flex shrink-0 items-center gap-2">
        <Image
          src={logoUrl || '/brand/vytanexa-symbol.svg'}
          alt="Vytanexa"
          width={28}
          height={28}
          className={`h-7 w-7 object-contain ${logoUrl ? 'rounded-md' : ''}`}
        />
        <span className="hidden font-sans text-lg font-bold text-brand-600 min-[390px]:inline">Vytanexa</span>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <div className="min-w-0 max-w-[185px]">
          <LocationChip tone="bar" />
        </div>
        <LanguageToggle />
      </div>
      <div className="flex shrink-0 items-center">
        <Link
          href="/notifications"
          aria-label={t('common.notifications')}
          className="relative flex h-11 w-11 items-center justify-center text-neutral-600"
        >
          <Bell className="h-6 w-6" />
          <NotificationBadge className="absolute right-1 top-1.5" />
        </Link>
        <AccountButton />
      </div>
    </header>
  );
}

export function TopBarSection({
  title,
  backHref = '/',
}: {
  title: string;
  backHref?: string;
}) {
  const t = useT();
  return (
    <header className="sticky top-0 z-topbar flex h-topbar items-center border-b border-neutral-100 bg-white px-2 shadow-sm">
      <Link
        href={backHref}
        aria-label={t('common.goBack')}
        className="flex h-11 w-11 items-center justify-center text-neutral-700"
      >
        <ChevronLeft className="h-6 w-6" />
      </Link>
      <h1 className="flex-1 text-center font-sans text-[17px] font-semibold text-neutral-900">
        {title}
      </h1>
      {/* Right-side spacer keeps the title visually centered against
          the fixed-width back button on the left */}
      <div className="h-11 w-11" />
    </header>
  );
}
