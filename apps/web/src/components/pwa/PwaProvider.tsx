'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { useUiStore } from '@/stores/ui-store';
import { useLocationStore } from '@/stores/location-store';
import { isStandalone, warmEmergencyCache } from '@/lib/pwa';
import { InstallPromptHost } from './InstallPromptHost';
import { recordInstallSuccess } from '@/lib/install-nudge-storage';
import { createUpdateLifecycle, type SerwistLike, type UpdateLifecycle } from '@/lib/pwa-update';

const WARM_KEY = 'vytanexa_emergency_warmed';
const WARM_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * PWA runtime (S22). Mounted once in the root layout.
 *  - registers /sw.js (production only)
 *  - surfaces "new version available" and applies it only on user consent
 *    (lifecycle rules + tests: lib/pwa-update.ts)
 *  - tracks connectivity for the offline banner
 *  - captures the install prompt globally (any screen can offer install)
 *  - keeps the emergency page/data warm in the offline cache
 */
export function PwaProvider() {
  const updateRef = useRef<UpdateLifecycle | null>(null);
  const { setUpdateAvailable, setOffline, setDeferredPrompt, setInstalled } = useUiStore.getState();
  const districtId = useLocationStore((s) => s.districtId);

  // --- install state + connectivity ---------------------------------------
  useEffect(() => {
    setInstalled(isStandalone());
    if (isStandalone()) recordInstallSuccess();
    setOffline(!navigator.onLine);

    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault(); // we show our own prompt
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      recordInstallSuccess();
    };
    const syncInstalled = () => {
      if (isStandalone()) {
        setInstalled(true);
        setDeferredPrompt(null);
        recordInstallSuccess();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('pageshow', syncInstalled);
    document.addEventListener('visibilitychange', syncInstalled);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('pageshow', syncInstalled);
      document.removeEventListener('visibilitychange', syncInstalled);
    };
  }, [setDeferredPrompt, setInstalled, setOffline]);

  // --- service worker registration + updates ------------------------------
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    const lifecycle = createUpdateLifecycle({
      createSerwist: async () => {
        const { Serwist } = await import('@serwist/window');
        return new Serwist('/sw.js', { scope: '/', type: 'classic' }) as unknown as SerwistLike;
      },
      setUpdateAvailable,
    });
    updateRef.current = lifecycle;
    void lifecycle.start();

    return () => {
      lifecycle.stop();
      updateRef.current = null;
    };
  }, [setUpdateAvailable]);

  // --- keep emergency data available offline ------------------------------
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator) || !navigator.onLine) return;

    let last = 0;
    try {
      last = Number(localStorage.getItem(WARM_KEY) ?? '0');
    } catch {
      /* storage blocked */
    }
    const stamp = `${districtId ?? ''}`;
    const lastDistrict = (() => {
      try {
        return localStorage.getItem(`${WARM_KEY}_district`) ?? '';
      } catch {
        return '';
      }
    })();
    // Re-warm if stale OR the user picked a different district.
    if (Date.now() - last < WARM_EVERY_MS && lastDistrict === stamp) return;

    navigator.serviceWorker.ready
      .then(() => warmEmergencyCache(districtId))
      .then(() => {
        try {
          localStorage.setItem(WARM_KEY, String(Date.now()));
          localStorage.setItem(`${WARM_KEY}_district`, stamp);
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});
  }, [districtId]);

  return (
    <>
      <PwaStatusUi
        onApplyUpdate={() => updateRef.current?.applyUpdate()}
        onDismissUpdate={() => updateRef.current?.dismiss()}
      />
      <InstallPromptHost />
    </>
  );
}

function PwaStatusUi({
  onApplyUpdate,
  onDismissUpdate,
}: {
  onApplyUpdate: () => void;
  onDismissUpdate: () => void;
}) {
  const t = useT('pwa');
  const updateAvailable = useUiStore((s) => s.updateAvailable);
  const isOffline = useUiStore((s) => s.isOffline);
  // After "Update now" the page reloads by itself once the new version takes
  // over; until then show progress instead of a dead-looking button.
  const [applying, setApplying] = useState(false);
  useEffect(() => {
    if (!applying) return;
    // Safety net: if the reload never comes, give the button back so the user can retry.
    const id = setTimeout(() => setApplying(false), 10_000);
    return () => clearTimeout(id);
  }, [applying]);

  return (
    <>
      {isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-0 z-toast w-full max-w-[480px] -translate-x-1/2 bg-neutral-800 px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] text-center text-[12px] font-medium text-white"
        >
          {t('offlineBanner')}
        </div>
      )}
      {updateAvailable && (
        <div
          role="alert"
          className="fixed bottom-[calc(theme(spacing.navbar)+12px+env(safe-area-inset-bottom))] left-1/2 z-toast flex w-[calc(100%-2rem)] max-w-[448px] -translate-x-1/2 items-center gap-3 rounded-xl bg-neutral-900 px-4 py-3 text-white shadow-lg"
        >
          <p className="min-w-0 flex-1 text-[13px] font-medium">{t('updateTitle')}</p>
          <button
            type="button"
            onClick={onDismissUpdate}
            disabled={applying}
            className="shrink-0 text-[13px] text-neutral-300 disabled:opacity-40"
          >
            {t('updateLater')}
          </button>
          <button
            type="button"
            onClick={() => {
              if (applying) return;
              setApplying(true);
              onApplyUpdate();
            }}
            aria-busy={applying}
            aria-label={t('updateAction')}
            className="flex h-8 min-w-[4.5rem] shrink-0 items-center justify-center rounded-md bg-white px-3 text-[13px] font-semibold text-neutral-900"
          >
            {applying ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              t('updateAction')
            )}
          </button>
        </div>
      )}
    </>
  );
}
