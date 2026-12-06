'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';

/** Shared frame for sign-in screens: deep-blue welcome panel + white action sheet. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const tCommon = useT('common');
  return (
    <div className="min-h-dvh bg-brand-700">
      <div className="mx-auto flex min-h-dvh w-full max-w-[32rem] flex-col">
        <header className="relative overflow-hidden px-6 pb-16 pt-5 text-white">
          {/* Brand symbol, cropped and tone-on-tone: a quiet signature, not an illustration. */}
          <Image
            src="/brand/vytanexa-symbol.svg"
            alt=""
            width={280}
            height={280}
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-10 h-72 w-72 opacity-[0.1] brightness-0 invert"
          />
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
            aria-label={tCommon('goBack')}
            className="relative -ml-2 flex h-11 w-11 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="relative mt-6 max-w-[16ch] text-[28px] font-bold leading-[1.15] tracking-tight">{title}</h1>
          <p className="relative mt-3 max-w-[30ch] text-[15px] leading-6 text-white/80">{subtitle}</p>
        </header>
        <main className="-mt-8 flex flex-1 flex-col rounded-t-[32px] bg-white px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-8">{children}</main>
      </div>
    </div>
  );
}
