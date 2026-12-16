import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import { firebaseConfig } from './config';

let cachedAppCheck: AppCheck | null = null;
let attemptedInit = false;

/**
 * Initializes Firebase App Check using free-tier reCAPTCHA v3 ONLY when
 * `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` / `firebaseConfig.recaptchaSiteKey` is
 * configured. Never triggers paid services or blocks startup when unconfigured.
 */
export function initOptionalAppCheck(): AppCheck | null {
  if (typeof window === 'undefined') return null;
  if (cachedAppCheck) return cachedAppCheck;
  if (attemptedInit) return null;
  attemptedInit = true;

  const siteKey = (
    firebaseConfig.recaptchaSiteKey ||
    process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ||
    ''
  ).trim();
  if (!siteKey) return null;

  try {
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    cachedAppCheck = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
    return cachedAppCheck;
  } catch {
    return null;
  }
}
