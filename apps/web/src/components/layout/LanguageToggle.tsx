'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Languages } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { useResolvedLocale } from '@/lib/i18n-client';

// Loaded on first tap only, same pattern as LocationPickerSheet.
const LanguageSheet = dynamic(
  () => import('@/components/settings/LanguageSheet').then((m) => m.LanguageSheet),
  { ssr: false }
);

const SHORT: Record<string, string> = { bn: 'বাং', en: 'EN', hi: 'हिं' };

/** Top-bar language switcher: shows the active language, opens the shared language sheet. */
export function LanguageToggle() {
  const [open, setOpen] = useState(false);
  const locale = useResolvedLocale();
  const t = useT('common');

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('selectLanguage')}
        className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-neutral-200 px-2.5 text-[12px] font-semibold text-neutral-700 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
      >
        <Languages className="h-3.5 w-3.5" aria-hidden />
        {SHORT[locale] ?? locale.toUpperCase()}
      </button>
      {open && (
        <LanguageSheet open={open} onClose={() => setOpen(false)} currentLanguage={locale} isSignedIn={false} />
      )}
    </>
  );
}
