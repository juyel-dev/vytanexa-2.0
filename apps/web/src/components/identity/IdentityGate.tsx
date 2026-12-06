'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { AnonymousAvatar } from '@/components/shared/AnonymousAvatar';
import { useViewer, type ViewerState } from './useViewer';

/** Card shown instead of a form when the person isn't signed in. Returns them to this page after sign-in. */
export function SignInPrompt({ title, hint }: { title: string; hint: string }) {
  const t = useT('common');
  // Read from the address bar after mount (no useSearchParams, so cached pages never need a Suspense boundary).
  const [returnUrl, setReturnUrl] = useState('%2F');
  useEffect(() => setReturnUrl(encodeURIComponent(window.location.pathname + window.location.search)), []);
  return (
    <div className="flex flex-col items-center px-2 py-6 text-center">
      <span aria-hidden className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <Lock className="h-6 w-6" />
      </span>
      <p className="text-[16px] font-semibold text-neutral-900">{title}</p>
      <p className="mt-1 max-w-[280px] text-[13px] leading-relaxed text-neutral-500">{hint}</p>
      <Link
        href={`/auth/login?returnUrl=${returnUrl}`}
        className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-xl bg-brand-600 text-[15px] font-semibold text-white active:bg-brand-700"
      >
        {t('signIn')}
      </Link>
    </div>
  );
}

/** "Posting as [avatar] Juyel H." — shows the person exactly what will appear publicly. */
export function PostingAs({ viewer, hidden = false }: { viewer: Extract<ViewerState, { state: 'user' }>; hidden?: boolean }) {
  const t = useT('common');
  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl bg-neutral-50 px-3 py-2.5">
      {hidden ? (
        <AnonymousAvatar variant="frosted" className="h-9 w-9" />
      ) : (
        <UserAvatar src={viewer.avatarUrl} name={viewer.publicName} className="h-9 w-9 text-[14px]" />
      )}
      <div className="min-w-0">
        <p className="text-[12px] text-neutral-500">{t('postingAs')}</p>
        <p className="truncate text-[14px] font-semibold text-neutral-900">{hidden ? t('anonymous') : viewer.publicName}</p>
        {!hidden && <p className="text-[12px] text-neutral-500">{t('publicNameNote')}</p>}
      </div>
    </div>
  );
}

/** Loading shimmer / sign-in prompt / form, so each sheet only supplies its form. */
export function WithViewer({
  signInTitle,
  signInHint,
  children,
}: {
  signInTitle: string;
  signInHint: string;
  children: (viewer: Extract<ViewerState, { state: 'user' }>) => React.ReactNode;
}) {
  const viewer = useViewer();
  if (viewer.state === 'loading') return <div aria-hidden className="h-40 animate-pulse rounded-xl bg-neutral-100" />;
  if (viewer.state === 'guest') return <SignInPrompt title={signInTitle} hint={signInHint} />;
  return <>{children(viewer)}</>;
}

export { useViewer };
