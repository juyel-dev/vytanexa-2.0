'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useT } from '@vytanexa/i18n/client';
import { Home, Stethoscope, Search, Building2, Menu, type LucideIcon } from 'lucide-react';

/**
 * Bottom Navigation — VYTANEXA-BLUEPRINT.md § S02 § 2.1
 *
 * 5 tabs: Home · Doctors · Search (center pill) · Hospitals · More.
 * Always visible — never hides on scroll (intentional accessibility
 * decision, documented in S02 § 8 "Scroll & Interaction Behavior").
 *
 * Icon note: the spec calls for separate filled/outline icon variants
 * per active state. Lucide (single-weight icon set) doesn't ship that
 * distinction, so active state is instead communicated via color
 * (brand-600) + a heavier stroke-width — a deliberate, documented
 * adaptation of the spec to the actual icon library in use, not a
 * missed detail.
 */

type NavItem = {
  href: string;
  labelKey: 'nav.home' | 'nav.doctors' | 'nav.search' | 'nav.hospitals' | 'nav.more';
  icon: LucideIcon;
  isCenter?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { href: '/', labelKey: 'nav.home', icon: Home },
  { href: '/doctors', labelKey: 'nav.doctors', icon: Stethoscope },
  { href: '/search', labelKey: 'nav.search', icon: Search, isCenter: true },
  { href: '/hospitals', labelKey: 'nav.hospitals', icon: Building2 },
  { href: '/more', labelKey: 'nav.more', icon: Menu },
];

export function BottomNav() {
  const pathname = usePathname();
  const t = useT();

  // BUGFIX (2026-09): was `inset-x-0`, stretching edge-to-edge across the
  // whole viewport even inside layout.tsx's centered 480px app shell
  // (fixed positioning escapes normal-flow ancestors, so a bounded parent
  // alone doesn't constrain it). left-1/2 + -translate centers a
  // 480px-max column instead, matching the shell on desktop while staying
  // identical on mobile (viewport already ≤480px).
  const navClassName =
    'fixed bottom-0 left-1/2 z-navbar flex h-navbar w-full max-w-[480px] -translate-x-1/2 items-stretch border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]';

  return (
    <nav className={navClassName} aria-label={t('nav.mainNavAriaLabel')} data-install-bottom-surface>
      {NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => {
        const label = t(labelKey);
        const isActive = href === '/' ? pathname === '/' : pathname.startsWith(href);

        return (
          <Link
            key={href}
            href={href}
            className="flex flex-1 flex-col items-center justify-center gap-0.5 transition-transform duration-100 active:scale-90"
            aria-current={isActive ? 'page' : undefined}
          >
            <span
              className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${
                isActive ? 'bg-brand-50' : ''
              }`}
            >
              <Icon
                className={`h-6 w-6 ${isActive ? 'text-brand-600' : 'text-neutral-400'}`}
                strokeWidth={isActive ? 2.5 : 2}
                aria-hidden
              />
            </span>
            <span
              className={`text-[11px] ${
                isActive ? 'font-semibold text-brand-600' : 'font-normal text-neutral-400'
              }`}
            >
              {label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
