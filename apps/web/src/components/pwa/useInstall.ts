'use client';

import { useCallback, useEffect, useState } from 'react';
import { useUiStore } from '@/stores/ui-store';
import { isIos, isStandalone } from '@/lib/pwa';
import { recordInstallExplicitDecline, recordInstallInterest } from '@/lib/install-nudge-storage';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export type InstallResult = 'accepted' | 'dismissed' | 'ios' | 'unavailable' | 'error';

/**
 * Shared install capability and action for the automatic ribbon, Footer and
 * More page. A native-dialog dismissal is an explicit decline; opening iOS
 * guidance is an install-interest signal, never a decline.
 */
export function useInstall() {
  const deferredPrompt = useUiStore((s) => s.deferredPrompt);
  const setDeferredPrompt = useUiStore((s) => s.setDeferredPrompt);
  const isInstalled = useUiStore((s) => s.isInstalled);
  const [ios, setIos] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);

  useEffect(() => {
    const syncPlatform = () => setIos(isIos() && !isStandalone());
    syncPlatform();
    window.addEventListener('pageshow', syncPlatform);
    document.addEventListener('visibilitychange', syncPlatform);
    return () => {
      window.removeEventListener('pageshow', syncPlatform);
      document.removeEventListener('visibilitychange', syncPlatform);
    };
  }, []);

  const canInstall = !isInstalled && (!!deferredPrompt || ios);

  const install = useCallback(async (): Promise<InstallResult> => {
    if (isInstalled) return 'unavailable';

    if (deferredPrompt) {
      const evt = deferredPrompt as BeforeInstallPromptEvent;
      try {
        await evt.prompt();
        const choice = await evt.userChoice;
        if (choice.outcome === 'dismissed') recordInstallExplicitDecline();
        return choice.outcome;
      } catch {
        // A failed/expired prompt is not the same as a user's explicit decline.
        return 'error';
      } finally {
        setDeferredPrompt(null);
      }
    }

    if (ios) {
      recordInstallInterest();
      setStepsOpen(true);
      return 'ios';
    }

    return 'unavailable';
  }, [deferredPrompt, ios, isInstalled, setDeferredPrompt]);

  const closeSteps = useCallback(() => setStepsOpen(false), []);

  return { canInstall, install, stepsOpen, closeSteps };
}
