'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useT } from '@vytanexa/i18n/client';
import { useFirebase } from '@/components/firebase/FirebaseProvider';
import { createClient } from '@/lib/supabase/client';
import { BTN_PRIMARY, Notice } from '@/components/auth/ui';
import { type PortalErrorKey, DOCTOR_TERMS_VERSION, INVITE_STORAGE_KEY, isPlausibleToken, portalErrorKey, readInviteToken } from '@/lib/doctor-portal';

type Phase = 'checking' | 'invalid' | 'signin' | 'ready';

/**
 * Invite link landing. The token lives in the URL fragment so it never reaches a server or a log.
 * It is moved into sessionStorage (and the fragment removed) so it survives the sign-in round trip.
 */
export function JoinClient() {
  const t = useT('doctorPortal');
  const router = useRouter();
  const { authReady, user } = useFirebase();
  const [phase, setPhase] = useState<Phase>('checking');
  const [token, setToken] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<PortalErrorKey | null>(null);

  useEffect(() => {
    let found: string | null = readInviteToken(window.location.hash);
    try {
      if (found) {
        sessionStorage.setItem(INVITE_STORAGE_KEY, found);
      } else {
        const stored = sessionStorage.getItem(INVITE_STORAGE_KEY);
        found = stored && isPlausibleToken(stored) ? stored : null;
      }
    } catch {
      /* storage can be blocked; the fragment still works for a signed-in visitor */
    }
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
    if (!found) {
      setPhase('invalid');
      return;
    }
    setToken(found);
    if (authReady) {
      setPhase(user ? 'ready' : 'signin');
    }
  }, [authReady, user]);

  const accept = async () => {
    if (!token) return;
    setBusy(true);
    setErrorKey(null);
    const { error } = await createClient().rpc('redeem_doctor_invite', {
      p_token: token,
      p_consent_version: DOCTOR_TERMS_VERSION,
    });
    setBusy(false);
    if (error) {
      const key = portalErrorKey(error.message);
      setErrorKey(key);
      if (key === 'inviteInvalid') setPhase('invalid');
      return;
    }
    try {
      sessionStorage.removeItem(INVITE_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    router.replace('/doctor');
  };

  const legal = (chunks: React.ReactNode, href: string) => (
    <Link href={href} className="underline underline-offset-2">
      {chunks}
    </Link>
  );

  if (phase === 'checking') {
    return <p className="px-4 py-10 text-center text-[14px] text-neutral-500">{t('join.checking')}</p>;
  }

  return (
    <div className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 py-8">
      {phase === 'invalid' && (
        <>
          <h1 className="text-[20px] font-bold text-neutral-900">{t('join.invalidTitle')}</h1>
          <p className="text-[14px] leading-6 text-neutral-600">{t('join.invalidBody')}</p>
          {errorKey && errorKey !== 'inviteInvalid' && <Notice>{t(`errors.${errorKey}`)}</Notice>}
        </>
      )}

      {phase === 'signin' && (
        <>
          <h1 className="text-[20px] font-bold text-neutral-900">{t('join.signInTitle')}</h1>
          <p className="text-[14px] leading-6 text-neutral-600">{t('join.signInBody')}</p>
          <Link href="/auth/login?returnUrl=%2Fdoctor%2Fjoin" className={BTN_PRIMARY}>
            {t('join.signIn')}
          </Link>
        </>
      )}

      {phase === 'ready' && (
        <>
          <h1 className="text-[20px] font-bold text-neutral-900">{t('join.title')}</h1>
          <label className="flex items-start gap-3 text-[13px] leading-5 text-neutral-700">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600"
            />
            <span>
              {t.rich('join.consent', {
                terms: (c) => legal(c, '/page/terms'),
                privacy: (c) => legal(c, '/page/privacy'),
              })}
            </span>
          </label>
          {errorKey && <Notice>{t(`errors.${errorKey}`)}</Notice>}
          <button type="button" onClick={accept} disabled={!agreed || busy} className={BTN_PRIMARY}>
            {busy ? t('join.accepting') : t('join.accept')}
          </button>
        </>
      )}
    </div>
  );
}
