'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/**
 * First-Run Gate: offers the short welcome (/onboarding) to first-time
 * visitors who open the HOME page. Deep links (a shared doctor/hospital
 * URL) and crawlers are never redirected, so the page they asked for loads.
 *
 * Renders nothing — this is a pure side-effect component, kept
 * separate from BottomNav/EmergencyFAB so it doesn't force those to
 * be Client Components too.
 */
export function FirstRunGate() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const firstRun = localStorage.getItem('vytanexa_first_run');
    if (!firstRun) {
      // Only the home page offers the welcome; a shared deep link opens exactly what was asked for.
      if (pathname === '/') router.replace('/onboarding');
      return;
    }
    // Migrate legacy localStorage-only completions to the cookie the
    // middleware reads (server can't see localStorage). Without this,
    // users who finished onboarding before the cookie existed would be
    // bounced back to /onboarding by the middleware on every visit.
    if (!document.cookie.includes('vytanexa_first_run=done')) {
      document.cookie = 'vytanexa_first_run=done; path=/; max-age=31536000';
    }
  }, [router, pathname]);

  return null;
}
