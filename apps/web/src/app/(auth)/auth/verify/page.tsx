'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@vytanexa/i18n/client';
import { AuthShell } from '@/components/auth/AuthShell';
import { Notice } from '@/components/auth/ui';

const RESEND_SECONDS = 30;

export default function VerifyPage() {
  return (
    <Suspense fallback={null}>
      <VerifyPageContent />
    </Suspense>
  );
}

/**
 * OTP Verification — VYTANEXA-BLUEPRINT.md § S03 "OTP VERIFICATION
 * SCREEN". 6 auto-advancing digit boxes, auto-verify on the 6th
 * digit (no submit button, per spec), 30s resend countdown.
 */
function VerifyPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const phone = searchParams.get('phone') ?? '';
  const returnUrl = searchParams.get('returnUrl') ?? '/';

  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resendIn, setResendIn] = useState(RESEND_SECONDS);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const t = useT('auth');

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setInterval(() => setResendIn((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  const verifyCode = async (code: string) => {
    setVerifying(true);
    setError(null);
    const supabase = createClient();
    const { error: verifyError } = await supabase.auth.verifyOtp({
      phone,
      token: code,
      type: 'sms',
    });
    setVerifying(false);

    if (verifyError) {
      setError(t('invalidCode'));
      setDigits(Array(6).fill(''));
      inputRefs.current[0]?.focus();
      return;
    }

    localStorage.setItem('vytanexa_first_run', 'done');
    localStorage.removeItem('vytanexa_user_guest');
    document.cookie = 'vytanexa_first_run=done; path=/; max-age=31536000';
    router.replace(returnUrl);
  };

  const handleChange = (index: number, value: string) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = digit;
    setDigits(next);

    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
    if (next.every((d) => d) && next.join('').length === 6) {
      verifyCode(next.join(''));
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      setDigits(pasted.split(''));
      verifyCode(pasted);
    }
  };

  const handleResend = async () => {
    if (resendIn > 0) return;
    const supabase = createClient();
    await supabase.auth.signInWithOtp({ phone });
    setResendIn(RESEND_SECONDS);
  };

  return (
    <AuthShell title={t('verifyTitle')} subtitle={t('verifySubtitle', { phone })}>
      <div className="flex justify-center gap-2" onPaste={handlePaste}>
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={(el) => {
              inputRefs.current[i] = el;
            }}
            value={digit}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !digit && i > 0) {
                inputRefs.current[i - 1]?.focus();
              }
            }}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            maxLength={1}
            disabled={verifying}
            aria-label={`${i + 1} / 6`}
            className="h-14 w-11 rounded-lg border border-neutral-200 bg-white text-center text-[22px] font-bold text-neutral-900 transition-colors focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/25 disabled:bg-neutral-50 sm:w-12"
          />
        ))}
      </div>

      <div className="mt-5 min-h-[44px]" aria-live="polite">
        {error && <Notice>{error}</Notice>}
        {verifying && !error && <p className="text-center text-[13px] text-neutral-500">{t('verifying')}</p>}
      </div>

      <div className="mt-4 text-center">
        {resendIn > 0 ? (
          <p className="text-[13px] text-neutral-500">{t('resendCountdown', { seconds: resendIn })}</p>
        ) : (
          <button type="button" onClick={handleResend} className="min-h-11 px-3 text-[14px] font-semibold text-brand-600 hover:text-brand-700">
            {t('resend')}
          </button>
        )}
      </div>

      <div className="mt-auto pt-8 text-center">
        <button type="button" onClick={() => router.back()} className="min-h-11 px-3 text-[14px] font-medium text-neutral-600 underline underline-offset-2">
          {t('wrongNumber')}
        </button>
      </div>
    </AuthShell>
  );
}
