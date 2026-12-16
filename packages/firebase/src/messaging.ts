import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type MessagePayload,
  type Messaging,
} from 'firebase/messaging';
import { firebaseConfig } from './config';

let messagingPromise: Promise<Messaging | null> | null = null;

function resolveVapidKey(): string {
  return (
    firebaseConfig.vapidKey ||
    process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    ''
  ).trim();
}

export function isFcmConfigured(): boolean {
  return Boolean(
    resolveVapidKey() &&
      firebaseConfig.messagingSenderId &&
      firebaseConfig.appId &&
      firebaseConfig.apiKey
  );
}

export async function isFcmSupported(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!('serviceWorker' in navigator) || !('Notification' in window)) return false;
  try {
    return await isSupported();
  } catch {
    return false;
  }
}

export async function getFirebaseMessagingClient(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  if (messagingPromise) return messagingPromise;
  messagingPromise = (async () => {
    const supported = await isFcmSupported();
    if (!supported) return null;
    try {
      const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
      return getMessaging(app);
    } catch {
      return null;
    }
  })();
  return messagingPromise;
}

/**
 * Obtains an FCM registration token bound to the app's existing Serwist
 * ServiceWorkerRegistration (`/`), avoiding competing root SW registrations.
 */
export async function getFcmToken(
  serviceWorkerRegistration?: ServiceWorkerRegistration
): Promise<string | null> {
  const vapidKey = resolveVapidKey();
  if (!vapidKey) return null;
  const messaging = await getFirebaseMessagingClient();
  if (!messaging) return null;

  try {
    const swReg =
      serviceWorkerRegistration ?? (await navigator.serviceWorker.getRegistration('/'));
    const token = await getToken(messaging, {
      vapidKey,
      ...(swReg ? { serviceWorkerRegistration: swReg } : {}),
    });
    return token || null;
  } catch {
    return null;
  }
}

export async function deleteFcmToken(): Promise<void> {
  const messaging = await getFirebaseMessagingClient();
  if (!messaging) return;
  try {
    await deleteToken(messaging);
  } catch {
    // Ignore errors when no token is currently registered.
  }
}

export async function subscribeForegroundFcmMessages(
  handler: (payload: MessagePayload) => void
): Promise<() => void> {
  const messaging = await getFirebaseMessagingClient();
  if (!messaging) return () => {};
  return onMessage(messaging, handler);
}
