'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  auth,
  deleteFcmToken,
  getFcmToken,
  isFcmConfigured,
  isFcmSupported,
  subscribeForegroundFcmMessages,
} from '@vytanexa/firebase';
import { createClient } from '@/lib/supabase/client';
import { isIos, isStandalone } from '@/lib/pwa';

export type PushState =
  | 'loading'
  | 'unsupported' // browser has no Push API / FCM support
  | 'needs-install' // iPhone/iPad: push only works from the Home Screen app
  | 'unconfigured' // VAPID public key not set on this deployment
  | 'blocked' // permission denied in browser/OS settings
  | 'off'
  | 'on'
  | 'working';

const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ??
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ??
  '';

const FCM_TOKEN_STORAGE_KEY = 'vytanexa_fcm_token';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function currentLocale(): 'bn' | 'en' | 'hi' | undefined {
  const m = document.cookie.match(/(?:^|; )locale=(bn|en|hi)/);
  return (m?.[1] as 'bn' | 'en' | 'hi' | undefined) ?? undefined;
}

async function persistSubscription(
  sub: PushSubscription | null,
  fcmToken: string | null
): Promise<boolean> {
  const json = sub?.toJSON();
  const endpoint = json?.endpoint ?? (fcmToken ? `https://fcm.googleapis.com/fcm/send/${fcmToken}` : '');
  if (!endpoint) return false;

  // When authenticated on the client, write directly with Firebase Auth context
  // so Firestore security rules (`request.auth.uid == user_id`) validate cleanly.
  if (auth.currentUser) {
    const { data, error } = await createClient().rpc('register_push_subscription', {
      p_endpoint: endpoint,
      p_fcm_token: fcmToken ?? endpoint,
      p_p256dh: json?.keys?.p256dh ?? undefined,
      p_auth: json?.keys?.auth ?? undefined,
      p_locale: currentLocale(),
      p_user_agent: navigator.userAgent,
    } as never);
    if (!error && data === 'ok') return true;
  }

  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(json?.endpoint && json?.keys?.p256dh && json?.keys?.auth
        ? { subscription: json }
        : {}),
      ...(fcmToken ? { fcmToken } : {}),
      locale: currentLocale(),
    }),
  });
  return res.ok;
}

/**
 * FCM + Web Push state machine for the current device.
 * Obtains an FCM registration token bound to the Serwist service worker
 * (falling back to standard PushManager VAPID if FCM is unavailable), and
 * refreshes the device link on mount when permission is granted.
 */
export function usePushNotifications() {
  const [state, setState] = useState<PushState>('loading');
  const [error, setError] = useState<string | null>(null);

  const detect = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const fcmSupported = await isFcmSupported();
    const webPushSupported =
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

    if (!fcmSupported && !webPushSupported) {
      // iOS Safari tabs expose no PushManager until installed to Home Screen.
      setState(isIos() && !isStandalone() ? 'needs-install' : 'unsupported');
      return;
    }
    if (isIos() && !isStandalone()) return setState('needs-install');
    if (!VAPID_PUBLIC_KEY && !isFcmConfigured()) return setState('unconfigured');
    if (Notification.permission === 'denied') return setState('blocked');

    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      const cachedFcmToken = (() => {
        try {
          return localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
        } catch {
          return null;
        }
      })();

      if ((sub || cachedFcmToken) && Notification.permission === 'granted') {
        setState('on');
        const freshToken = (reg ? await getFcmToken(reg) : null) ?? cachedFcmToken;
        if (freshToken) {
          try {
            localStorage.setItem(FCM_TOKEN_STORAGE_KEY, freshToken);
          } catch {
            /* storage unavailable */
          }
        }
        void persistSubscription(sub ?? null, freshToken).catch(() => {});
      } else {
        setState('off');
      }
    } catch {
      setState('off');
    }
  }, []);

  useEffect(() => {
    void detect();
  }, [detect]);

  // Listen to foreground FCM messages when notifications are enabled.
  useEffect(() => {
    if (state !== 'on') return;
    let active = true;
    let unsub: (() => void) | undefined;

    void subscribeForegroundFcmMessages((payload) => {
      if (!active || Notification.permission !== 'granted') return;
      const title = payload.notification?.title || payload.data?.title || 'Vytanexa';
      const body = payload.notification?.body || payload.data?.body || '';
      const url = payload.fcmOptions?.link || payload.data?.url || '/notifications';
      const tag = payload.data?.tag || 'vytanexa-fg';
      void navigator.serviceWorker.getRegistration('/').then((reg) => {
        if (!reg) return;
        return reg.showNotification(title, {
          body,
          icon: '/icons/icon-192x192.png',
          badge: '/icons/badge-96x96.png',
          tag,
          data: { url },
        });
      });
    }).then((fn) => {
      if (active) unsub = fn;
      else fn();
    });

    return () => {
      active = false;
      unsub?.();
    };
  }, [state]);

  const enable = useCallback(async () => {
    setError(null);
    setState('working');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const fcmToken = await getFcmToken(reg);
      let sub = await reg.pushManager.getSubscription();
      if (!sub && VAPID_PUBLIC_KEY) {
        sub = await reg.pushManager
          .subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
          })
          .catch(() => null);
      }

      if (!fcmToken && !sub) {
        setError('error');
        setState('off');
        return;
      }

      if (!(await persistSubscription(sub, fcmToken))) {
        await sub?.unsubscribe().catch(() => {});
        await deleteFcmToken();
        setError('error');
        setState('off');
        return;
      }

      if (fcmToken) {
        try {
          localStorage.setItem(FCM_TOKEN_STORAGE_KEY, fcmToken);
        } catch {
          /* ignore */
        }
      }
      setState('on');
    } catch {
      setError('error');
      setState('off');
    }
  }, []);

  const disable = useCallback(async () => {
    setError(null);
    setState('working');
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      const cachedFcmToken = (() => {
        try {
          return localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
        } catch {
          return null;
        }
      })();

      if (auth.currentUser) {
        await Promise.resolve(
          createClient().rpc('unregister_push_subscription', {
            p_endpoint: sub?.endpoint ?? '',
            p_fcm_token: cachedFcmToken ?? undefined,
          } as never)
        ).catch(() => {});
      } else if (sub || cachedFcmToken) {
        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: sub?.endpoint,
            fcmToken: cachedFcmToken ?? undefined,
          }),
        }).catch(() => {});
      }

      await deleteFcmToken();
      await sub?.unsubscribe().catch(() => {});
      try {
        localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      setState('off');
    } catch {
      setError('error');
      setState('on');
    }
  }, []);

  return { state, error, enable, disable };
}
