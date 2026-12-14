'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { auth } from '@vytanexa/firebase';
import { useT } from '@vytanexa/i18n/client';

export default function AdminLogin() {
  return (
    <Suspense fallback={null}>
      <AdminLoginContent />
    </Suspense>
  );
}

/**
 * Admin Login — Firebase Auth Google Sign-In only (Spark plan).
 * Posts the Firebase ID token to `/api/admin/login`, which verifies the
 * RS256 token and checks custom claims / active `admin_users` membership.
 */
function AdminLoginContent() {
  const t = useT('auth');
  const router = useRouter();
  const searchParams = useSearchParams();
  const requested = searchParams.get('next') ?? '/';
  const next =
    requested.startsWith('/') && !requested.startsWith('//') && !requested.startsWith('/\\')
      ? requested
      : '/';
  const accessDenied = searchParams.get('error') === 'access_denied';

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(accessDenied ? t('accessDenied') : null);

  const handleGoogleSignIn = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      const idToken = await credential.user.getIdToken();

      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }).catch(() => null);

      if (!res || !res.ok) {
        const data = res ? await res.json().catch(() => null) : null;
        await signOut(auth).catch(() => {});
        setError(data?.error ?? t('accessDenied'));
        return;
      }

      router.push(next);
      router.refresh();
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError(t('accessDenied'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-brand-600 text-xl font-bold text-white">
            V
          </div>
          <h1 className="mt-3 text-admin-h1 text-neutral-900">{t('loginHeading')}</h1>
          <p className="mt-1 text-admin-body text-neutral-500">
            Vytanexa Admin Panel — internal operator tool
          </p>
        </div>

        <div className="flex flex-col gap-3">
          {error && <p className="text-center text-admin-body text-emergency-600">{error}</p>}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-md border border-admin-border bg-white px-4 text-admin-body font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden>
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            {loading ? 'সাইন ইন হচ্ছে...' : 'Google দিয়ে সাইন ইন'}
          </button>
        </div>

        <p className="mt-4 text-center text-admin-small text-neutral-400">
          No public signup — accounts are authorized by super_admin (A14).
        </p>
      </div>
    </div>
  );
}