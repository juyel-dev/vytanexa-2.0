'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { HelpCircle, Heart, Star } from 'lucide-react';
import { auth } from '@vytanexa/firebase';
import { useT } from '@vytanexa/i18n/client';
import { useFirebase } from '@/components/firebase/FirebaseProvider';
import { AuthShell } from '@/components/auth/AuthShell';
import { BTN_OUTLINE, GoogleMark, Notice } from '@/components/auth/ui';

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageContent />
    </Suspense>
  );
}

const safeReturn = (url: string) =>
  url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\') ? url : '/';

/**
 * Sign in via Firebase Auth (Google Sign-In only on Spark plan — Phone OTP removed).
 * A deep-blue welcome panel carries the brand; the white sheet below holds the Google button.
 */
function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = safeReturn(searchParams.get('returnUrl') ?? '/');
  const { authReady, user } = useFirebase();

  const [loading, setLoading] = useState(false);
  const t = useT('auth');
  const [oauthError] = useState(searchParams.get('error') === 'oauth');
  const [formError, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authReady && user) {
      router.replace(returnUrl);
    }
  }, [authReady, user, router, returnUrl]);

  const error = formError ?? (oauthError ? t('oauthFailed') : null);

  const handleGoogleSignin = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      const idToken = await credential.user.getIdToken();
      const sessionRes = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      if (!sessionRes.ok) {
        throw new Error('session_sync_failed');
      }
      try {
        localStorage.setItem('vytanexa_first_run', 'done');
        localStorage.removeItem('vytanexa_user_guest');
        document.cookie = 'vytanexa_first_run=done; path=/; max-age=31536000';
      } catch {
        /* ignore storage restrictions */
      }
      router.replace(returnUrl);
      router.refresh();
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError(t('oauthFailed'));
      }
    } finally {
      setLoading(false);
    }
  };

  const perks = [
    { Icon: Heart, text: t('perkFavorites') },
    { Icon: HelpCircle, text: t('perkQa') },
    { Icon: Star, text: t('perkReviews') },
  ];

  return (
    <AuthShell title={t('loginTitle')} subtitle={t('loginSubtitle')}>
      {authReady && error && (
        <div className="mb-5">
          <Notice>{error}</Notice>
        </div>
      )}

      {!authReady && (
        <div role="status" aria-label={t('loadingMethods')} className="animate-pulse space-y-3">
          <div className="h-12 rounded-lg bg-neutral-100" />
        </div>
      )}

      {authReady && !user && (
        <div className="flex flex-col gap-4">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignin()}
            className={BTN_OUTLINE}
          >
            <GoogleMark />
            {loading ? t('verifying') : t('continueGoogle')}
          </button>
        </div>
      )}

      <ul className="mt-8 flex flex-col gap-3 border-t border-neutral-100 pt-6">
        {perks.map(({ Icon, text }) => (
          <li key={text} className="flex items-center gap-3 text-[14px] text-neutral-700">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            {text}
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-8 text-center">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center px-3 text-[14px] font-semibold text-brand-600 hover:text-brand-700"
        >
          {t('continueGuest')}
        </Link>
        <p className="mx-auto mt-2 max-w-[34ch] text-[12px] leading-5 text-neutral-500">
          {t.rich('legalNote', {
            terms: (c) => (
              <Link href="/page/terms" className="underline underline-offset-2">
                {c}
              </Link>
            ),
            privacy: (c) => (
              <Link href="/page/privacy" className="underline underline-offset-2">
                {c}
              </Link>
            ),
          })}
        </p>
      </div>
    </AuthShell>
  );
}
