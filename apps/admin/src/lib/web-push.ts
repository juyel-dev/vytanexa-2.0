import 'server-only';
import { createSign } from 'node:crypto';
import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { firebaseConfig } from '@vytanexa/firebase/config';
import { dropOptedOut, isOptedOut, preferenceKeyFor, type PrefKey } from './push-recipients';
import { MAX_ATTEMPTS, describeSendError } from './push-report';

/**
 * FCM HTTP v1 + Web Push (VAPID fallback) delivery for admin notifications (PWA).
 *
 * Works 100% on the Firebase Spark plan (no Cloud Functions required):
 *   - Primary: FCM HTTP v1 (`FIREBASE_SERVICE_ACCOUNT_JSON` or `FCM_CLIENT_EMAIL` + `FCM_PRIVATE_KEY`)
 *   - Fallback: standard Web Push VAPID (`NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY`)
 *
 * Dead/unregistered tokens (`UNREGISTERED`, `NOT_FOUND`, HTTP 404/410) are deleted automatically.
 */

export type PushResult =
  | { configured: false }
  | { configured: true; sent: number; failed: number; removed: number; skipped: number; optedOut: number };

type NotificationForPush = {
  id: string;
  type: string;
  title: string;
  body: string;
  target_url: string | null;
  target_user_id: string | null;
};

const PAGE = 500;
const CONCURRENCY = 25;
const TIME_BUDGET_MS = 45_000;
const USER_LOOKUP_CHUNK = 100;

type Sub = {
  id: string;
  endpoint: string;
  fcm_token?: string | null;
  p256dh: string | null;
  auth: string | null;
  user_id: string | null;
};
type DeliveryStatus = 'sent' | 'failed' | 'skipped' | 'removed';
type DeliveryRecord = {
  notification_id: string;
  subscription_id: string;
  status: DeliveryStatus;
  attempts: number;
  error: string | null;
  updated_at: string;
};

type FcmServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

function readFcmServiceAccount(): FcmServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Partial<FcmServiceAccount>;
      if (parsed.client_email && parsed.private_key) {
        return {
          project_id: parsed.project_id || firebaseConfig.projectId,
          client_email: parsed.client_email,
          private_key: parsed.private_key.replace(/\\n/g, '\n'),
        };
      }
    } catch {
      /* fall through to individual env vars */
    }
  }
  const clientEmail = process.env.FCM_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FCM_PRIVATE_KEY?.trim();
  if (clientEmail && privateKey) {
    return {
      project_id: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    };
  }
  return null;
}

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

async function getFcmAccessToken(sa: FcmServiceAccount): Promise<string> {
  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAtMs - 60_000) {
    return cachedAccessToken.token;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');

  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(sa.private_key, 'base64url');
  const assertion = `${header}.${claim}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) {
    throw new Error(`FCM OAuth token failed: HTTP ${res.status}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in?: number };
  cachedAccessToken = {
    token: json.access_token,
    expiresAtMs: Date.now() + (json.expires_in ?? 3600) * 1000,
  };
  return json.access_token;
}

async function sendViaFcmV1(
  sa: FcmServiceAccount,
  accessToken: string,
  fcmToken: string,
  n: NotificationForPush,
  emergency: boolean
): Promise<void> {
  const targetUrl = n.target_url || '/notifications';
  const title = clip(n.title, 80);
  const body = clip(n.body, 240);
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: fcmToken,
          notification: {
            title,
            body,
          },
          data: {
            title,
            body,
            url: targetUrl,
            type: n.type,
            tag: `n-${n.id}`,
          },
          webpush: {
            headers: {
              TTL: String(emergency ? 24 * 3600 : 12 * 3600),
              Urgency: emergency ? 'high' : 'normal',
            },
            fcm_options: {
              link: targetUrl,
            },
          },
        },
      }),
    }
  );
  if (res.ok) return;

  const text = await res.text().catch(() => '');
  const isUnregistered =
    res.status === 404 ||
    res.status === 410 ||
    text.includes('UNREGISTERED') ||
    text.includes('NOT_FOUND');
  const err = new Error(isUnregistered ? 'HTTP 410' : `FCM HTTP ${res.status}`) as Error & {
    statusCode?: number;
  };
  err.statusCode = isUnregistered ? 410 : res.status;
  throw err;
}

/** Ids (among `userIds`) whose saved preferences switch `key` off. */
async function optedOutUsers(
  supabase: SupabaseClient<Database>,
  userIds: string[],
  key: PrefKey
): Promise<Set<string>> {
  const out = new Set<string>();
  for (let k = 0; k < userIds.length; k += USER_LOOKUP_CHUNK) {
    const { data, error } = await supabase
      .from('users')
      .select('id, notification_prefs')
      .in('id', userIds.slice(k, k + USER_LOOKUP_CHUNK));
    if (error) throw new Error(`notification_prefs read failed: ${error.message}`);
    for (const u of (data ?? []) as { id: string; notification_prefs?: unknown }[]) {
      if (isOptedOut(u.notification_prefs, key)) out.add(u.id);
    }
  }
  return out;
}

let configuredVapid: boolean | null = null;
function configureVapid(): boolean {
  if (configuredVapid !== null) return configuredVapid;
  const pub =
    process.env.VAPID_PUBLIC_KEY ||
    process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (configuredVapid = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:noreply@vytanexa.app', pub, priv);
  return (configuredVapid = true);
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export type PushMode = 'all' | 'retry';

/** Devices still worth retrying for this notification (failed/skipped, attempts left), with their attempt counts. */
async function retryTargets(supabase: SupabaseClient<Database>, notificationId: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const { data, error } = await supabase
    .from('push_deliveries')
    .select('subscription_id, attempts')
    .eq('notification_id', notificationId)
    .in('status', ['failed', 'skipped'])
    .lt('attempts', MAX_ATTEMPTS);
  if (error) throw new Error(`push_deliveries read failed: ${error.message}`);
  for (const r of data ?? []) out.set(r.subscription_id, r.attempts);
  return out;
}

/**
 * Sends FCM / Web Push for one notification. `mode: 'all'` covers every device; `mode: 'retry'` covers only
 * devices that failed or were skipped earlier (never a device that already received it).
 */
export async function sendPushForNotification(
  supabase: SupabaseClient<Database>,
  n: NotificationForPush,
  mode: PushMode = 'all'
): Promise<PushResult> {
  const sa = readFcmServiceAccount();
  const hasVapid = configureVapid();
  if (!sa && !hasVapid) return { configured: false };

  const fcmAccessToken = sa ? await getFcmAccessToken(sa).catch(() => null) : null;
  if (!fcmAccessToken && !hasVapid) return { configured: false };

  const emergency = n.type === 'emergency';
  const payload = JSON.stringify({
    title: clip(n.title, 80),
    body: clip(n.body, 240),
    url: n.target_url || '/notifications',
    type: n.type,
    tag: `n-${n.id}`,
  });
  const options = {
    TTL: emergency ? 24 * 3600 : 12 * 3600,
    urgency: emergency ? ('high' as const) : ('normal' as const),
  };

  const deadline = Date.now() + TIME_BUDGET_MS;
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let optedOut = 0;
  let removed = 0;
  const prefKey = preferenceKeyFor(n.type);
  const prior = mode === 'retry' ? await retryTargets(supabase, n.id) : new Map<string, number>();
  const retryIds = [...prior.keys()];
  let retryCursor = 0;
  let after = '';

  for (;;) {
    let page: Sub[];
    if (mode === 'retry') {
      if (retryCursor >= retryIds.length) break;
      const chunk = retryIds.slice(retryCursor, retryCursor + 200);
      retryCursor += chunk.length;
      const { data, error } = await supabase
        .from('push_subscriptions')
        .select('id, endpoint, fcm_token, p256dh, auth, user_id')
        .in('id', chunk);
      if (error) throw new Error(`push_subscriptions read failed: ${error.message}`);
      page = (data ?? []) as unknown as Sub[];
      const found = new Set(page.map((s) => s.id));
      const missing = chunk.filter((id) => !found.has(id));
      if (missing.length) {
        removed += missing.length;
        await saveDeliveries(
          supabase,
          missing.map((id) =>
            record(n.id, id, 'removed', (prior.get(id) ?? 0) + 1, 'device no longer registered')
          )
        );
      }
      if (page.length === 0) continue;
    } else {
      let q = supabase
        .from('push_subscriptions')
        .select('id, endpoint, fcm_token, p256dh, auth, user_id')
        .order('id')
        .limit(PAGE);
      if (after) q = q.gt('id', after);
      if (n.type === 'personal') {
        if (!n.target_user_id) break;
        q = q.eq('user_id', n.target_user_id);
      }
      const { data, error } = await q;
      if (error) throw new Error(`push_subscriptions read failed: ${error.message}`);
      if (!data || data.length === 0) break;
      page = data as unknown as Sub[];
      after = page[page.length - 1]!.id;
    }

    let data = page;
    if (prefKey) {
      const userIds = [
        ...new Set(page.map((s) => s.user_id).filter((id): id is string => id !== null)),
      ];
      const optedOutIds = userIds.length
        ? await optedOutUsers(supabase, userIds, prefKey)
        : new Set<string>();
      data = dropOptedOut(page, optedOutIds);
      optedOut += page.length - data.length;
    }

    const records: DeliveryRecord[] = [];
    let i = 0;
    const worker = async () => {
      while (i < data.length) {
        const sub = data[i++]!;
        const attempts = (prior.get(sub.id) ?? 0) + 1;
        if (Date.now() > deadline) {
          skipped++;
          records.push(
            record(n.id, sub.id, 'skipped', Math.max(1, prior.get(sub.id) ?? 0), 'time budget reached')
          );
          continue;
        }
        try {
          const isStandaloneFcmToken =
            Boolean(sub.fcm_token) &&
            !sub.fcm_token!.startsWith('https://');
          if (sa && fcmAccessToken && isStandaloneFcmToken) {
            await sendViaFcmV1(sa, fcmAccessToken, sub.fcm_token!, n, emergency);
          } else if (hasVapid && sub.p256dh && sub.auth) {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              payload,
              options
            );
          } else {
            throw new Error('no compatible transport');
          }
          sent++;
          records.push(record(n.id, sub.id, 'sent', attempts, null));
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            removed++;
            records.push(record(n.id, sub.id, 'removed', attempts, `HTTP ${status}`));
            await supabase.from('push_subscriptions').delete().eq('id', sub.id);
          } else {
            failed++;
            records.push(record(n.id, sub.id, 'failed', attempts, describeSendError(err)));
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, data.length) }, worker));
    await saveDeliveries(supabase, records);

    if (mode === 'all' && page.length < PAGE) break;
  }

  return { configured: true, sent, failed, removed, skipped, optedOut };
}

function record(
  notificationId: string,
  subscriptionId: string,
  status: DeliveryStatus,
  attempts: number,
  error: string | null
): DeliveryRecord {
  return {
    notification_id: notificationId,
    subscription_id: subscriptionId,
    status,
    attempts,
    error,
    updated_at: new Date().toISOString(),
  };
}

async function saveDeliveries(supabase: SupabaseClient<Database>, rows: DeliveryRecord[]): Promise<void> {
  for (let k = 0; k < rows.length; k += 500) {
    const { error } = await supabase
      .from('push_deliveries')
      .upsert(rows.slice(k, k + 500), { onConflict: 'notification_id,subscription_id' });
    if (error) console.error('push_deliveries write failed:', error.message);
  }
}
