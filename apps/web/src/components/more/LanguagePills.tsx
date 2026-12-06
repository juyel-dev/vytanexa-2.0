'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LANGUAGE_OPTIONS } from '@/lib/i18n-client';
import { persistLanguage } from '@/lib/change-language';

/**
 * Inline language switcher for the More screen (issue #82): one tap, no
 * sheet. A radio group — arrow keys / screen readers get proper semantics.
 * Selection is optimistic; the pills stay disabled until the soft refresh
 * with the new messages has finished so a double-tap can't race the cookie.
 */
export function LanguagePills({
  current,
  isSignedIn,
  label,
}: {
  current: string;
  isSignedIn: boolean;
  label: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(current);
  const [busy, setBusy] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Follow the real locale (cookie-driven) once the refresh lands.
  useEffect(() => setSelected(current), [current]);

  const handleSelect = async (code: string) => {
    if (code === selected || busy || isPending) return;
    setSelected(code);
    setBusy(true);
    await persistLanguage(code, isSignedIn);
    setBusy(false);
    startTransition(() => router.refresh());
  };

  const disabled = busy || isPending;

  return (
    <div role="radiogroup" aria-label={label} aria-busy={disabled} className="flex flex-wrap gap-2">
      {LANGUAGE_OPTIONS.map((lang) => {
        const isSelected = selected === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            role="radio"
            aria-checked={isSelected}
            lang={lang.code}
            disabled={disabled}
            onClick={() => handleSelect(lang.code)}
            className={`h-11 min-w-[4.25rem] rounded-full border px-3.5 text-[13px] font-semibold transition-colors disabled:opacity-60 ${
              isSelected
                ? 'border-brand-600 bg-brand-600 text-white'
                : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100'
            }`}
          >
            {lang.native}
          </button>
        );
      })}
    </div>
  );
}
