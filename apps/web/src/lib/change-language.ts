import { clearPageCaches } from '@/lib/pwa';

/**
 * Persist a UI-language change: locale cookie (read server-side by the root
 * layout), service-worker cache purge (cached pages/manifest are in the old
 * language) and — for signed-in users — the profile's preferred_language.
 *
 * Shared by the Settings language sheet and the More screen's inline language
 * pills so both behave identically. The caller is responsible for
 * `router.refresh()` afterwards to pull in the new messages.
 */
export async function persistLanguage(code: string, isSignedIn: boolean): Promise<void> {
  document.cookie = `locale=${code}; path=/; max-age=31536000; SameSite=Lax`;
  clearPageCaches();

  if (isSignedIn) {
    await fetch('/api/account/profile', {
      method: 'PATCH',
      body: JSON.stringify({ preferred_language: code }),
    }).catch(() => {});
  }
}
