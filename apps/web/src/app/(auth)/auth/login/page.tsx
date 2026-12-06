"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { HelpCircle, Heart, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@vytanexa/i18n/client";
import { useAuthMethods } from "@/lib/use-auth-methods";
import { AuthShell } from "@/components/auth/AuthShell";
import { BTN_OUTLINE, BTN_PRIMARY, FIELD, Field, GoogleMark, Notice } from "@/components/auth/ui";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageContent />
    </Suspense>
  );
}

const safeReturn = (url: string) => (url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\") ? url : "/");

/**
 * Sign in. A deep-blue welcome panel carries the brand; the white sheet below holds the actions.
 * Methods shown follow the admin feature flags (Google / phone), so an unavailable method never
 * appears as a dead button.
 */
function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = safeReturn(searchParams.get("returnUrl") ?? "/");

  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const t = useT("auth");
  const [oauthError] = useState(searchParams.get("error") === "oauth");
  const [formError, setError] = useState<string | null>(null);
  // Until we know there is no session, show neither the error nor the form: a second callback can fail
  // while the first one has already signed the user in, and that must not flash "did not complete".
  const [sessionChecked, setSessionChecked] = useState(false);
  const tOnboarding = useT("onboarding");
  const tCommon = useT("common");

  // Already signed in (e.g. the OAuth callback ran twice): nothing to do here, carry on.
  useEffect(() => {
    let cancelled = false;
    void createClient().auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session) router.replace(returnUrl);
      else setSessionChecked(true);
    });
    return () => { cancelled = true; };
  }, [router, returnUrl]);

  const isValidPhone = /^[6-9]\d{9}$/.test(phone);
  const methods = useAuthMethods();
  const error = formError ?? (oauthError ? t("oauthFailed") : null);
  const unavailable = methods !== null && !methods.phone && !methods.google;

  const handleSendOtp = async () => {
    if (!isValidPhone) return;
    setLoading(true);
    setError(null);
    const { error: otpError } = await createClient().auth.signInWithOtp({ phone: `+91${phone}` });
    setLoading(false);
    if (otpError) {
      setError(tOnboarding("signin.otpSendFailed"));
      return;
    }
    router.push(`/auth/verify?phone=${encodeURIComponent(`+91${phone}`)}&returnUrl=${encodeURIComponent(returnUrl)}`);
  };

  const handleGoogleSignin = async () => {
    await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(returnUrl)}` },
    });
  };

  const perks = [
    { Icon: Heart, text: t("perkFavorites") },
    { Icon: HelpCircle, text: t("perkQa") },
    { Icon: Star, text: t("perkReviews") },
  ];

  return (
    <AuthShell title={t("loginTitle")} subtitle={t("loginSubtitle")}>
          {sessionChecked && error && <div className="mb-5"><Notice>{error}</Notice></div>}

          {(methods === null || !sessionChecked) && (
            <div role="status" aria-label={t("loadingMethods")} className="animate-pulse space-y-3">
              <div className="h-12 rounded-lg bg-neutral-100" />
              <div className="h-12 rounded-lg bg-neutral-100" />
            </div>
          )}

          {sessionChecked && unavailable && <Notice tone="info">{t("signInUnavailable")}</Notice>}

          {sessionChecked && methods && !unavailable && (
            <div className="flex flex-col gap-4">
              {methods.google && (
                <button type="button" onClick={handleGoogleSignin} className={BTN_OUTLINE}>
                  <GoogleMark />
                  {t("continueGoogle")}
                </button>
              )}

              {methods.phone && methods.google && (
                <div className="flex items-center gap-3" aria-hidden>
                  <span className="h-px flex-1 bg-neutral-200" />
                  <span className="text-[12px] text-neutral-400">{tCommon("or")}</span>
                  <span className="h-px flex-1 bg-neutral-200" />
                </div>
              )}

              {methods.phone && (
                <form onSubmit={(e) => { e.preventDefault(); void handleSendOtp(); }} className="flex flex-col gap-4">
                  <Field label={t("phoneLabelShort")} htmlFor="login-phone">
                    <div className="flex h-12 items-center rounded-lg border border-neutral-200 bg-white pl-3.5 transition-colors focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/25">
                      <span className="mr-2 border-r border-neutral-200 pr-3 text-[15px] font-medium text-neutral-600">+91</span>
                      <input
                        id="login-phone"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                        placeholder={tOnboarding("signin.phonePlaceholder")}
                        inputMode="numeric"
                        autoComplete="tel-national"
                        className="h-full min-w-0 flex-1 rounded-r-lg bg-transparent pr-3 text-[15px] text-neutral-900 outline-none placeholder:text-neutral-400"
                      />
                    </div>
                  </Field>
                  <button type="submit" disabled={!isValidPhone || loading} className={BTN_PRIMARY}>
                    {loading ? tOnboarding("signin.sending") : tOnboarding("signin.sendOtp")}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* What an account is for, taken from what the account actually contains. */}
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
            <Link href="/" className="inline-flex min-h-11 items-center px-3 text-[14px] font-semibold text-brand-600 hover:text-brand-700">
              {t("continueGuest")}
            </Link>
            <p className="mx-auto mt-2 max-w-[34ch] text-[12px] leading-5 text-neutral-500">
              {t.rich("legalNote", {
                terms: (c) => <Link href="/page/terms" className="underline underline-offset-2">{c}</Link>,
                privacy: (c) => <Link href="/page/privacy" className="underline underline-offset-2">{c}</Link>,
              })}
            </p>
          </div>
    </AuthShell>
  );
}
