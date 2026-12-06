import 'server-only';
import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { dropOptedOut, preferenceKeyFor } from './push-recipients';
import { MAX_ATTEMPTS, describeSendError } from './push-report';

/**
 * Web Push delivery for admin notifications (PWA).
 *
 * Env (set in the ADMIN Vercel project):
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY (or VAPID_PUBLIC_KEY) — same value as the user app
 *   VAPID_PRIVATE_KEY                                  — secret, admin only
 *   VAPID_SUBJECT                                      — e.g. mailto:you@example.com
 *
 * Delivery is best-effort and bounded: the admin request must finish inside
 * the serverless time limit, so sending stops at TIME_BUDGET_MS and reports
 * how many devices were left (`skipped`). Dead endpoints (404/410) are
 * deleted so the list self-cleans.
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

type Sub = { id: string; endpoint: string; p256dh: string; auth: string; user_id: string | null };
type DeliveryStatus = 'sent' | 'failed' | 'skipped' | 'removed';
type DeliveryRecord = { notification_id: string; subscription_id: string; status: DeliveryStatus; attempts: number; error: string | null; updated_at: string };

/** Ids (among `userIds`) whose saved preferences switch `key` off. */
async function optedOutUsers(
  supabase: SupabaseClient<Database>,
  userIds: string[],
  key: string
): Promise<Set<string>> {
  const out = new Set<string>();
  for (let k = 0; k < userIds.length; k += USER_LOOKUP_CHUNK) {
    const { data, error } = await supabase
      .from('users')
      .select('id')
      .in('id', userIds.slice(k, k + USER_LOOKUP_CHUNK))
      .eq(`notification_prefs->>${key}`, 'false');
    if (error) throw new Error(`notification_prefs read failed: ${error.message}`);
    for (const u of data ?? []) out.add(u.id);
  }
  return out;
}

let configured: boolean | null = null;
function configure(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (configured = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:noreply@vytanexa.app', pub, priv);
  return (configured = true);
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
 * Sends Web Push for one notification. `mode: 'all'` covers every device; `mode: 'retry'` covers only
 * devices that failed or were skipped earlier (never a device that already received it). Each device's
 * outcome is stored in push_deliveries so the result can be reported and retried safely.
 */
export async function sendPushForNotification(
  supabase: SupabaseClient<Database>,
  n: NotificationForPush,
  mode: PushMode = 'all'
): Promise<PushResult> {
  if (!configure()) return { configured: false };

  const emergency = n.type === 'emergency';
  const payload = JSON.stringify({
    title: clip(n.title, 80),
    body: clip(n.body, 240),
    url: n.target_url || '/notifications',
    type: n.type,
    tag: `n-${n.id}`,
  });
  // Emergency alerts: high urgency, valid 24h. Everything else: normal, 12h.
  const options = { TTL: emergency ? 24 * 3600 : 12 * 3600, urgency: emergency ? ('high' as const) : ('normal' as const) };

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
  let after = '00000000-0000-0000-0000-000000000000';

  for (;;) {
    let page: Sub[];
    if (mode === 'retry') {
      if (retryCursor >= retryIds.length) break;
      const chunk = retryIds.slice(retryCursor, retryCursor + 200);
      retryCursor += chunk.length;
      const { data, error } = await supabase
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth, user_id')
        .in('id', chunk);
      if (error) throw new Error(`push_subscriptions read failed: ${error.message}`);
      page = data ?? [];
      // A device that disappeared since (deleted/expired) can no longer be retried; record it as removed.
      const found = new Set(page.map((s) => s.id));
      const missing = chunk.filter((id) => !found.has(id));
      if (missing.length) {
        removed += missing.length;
        await saveDeliveries(
          supabase,
          missing.map((id) => record(n.id, id, 'removed', (prior.get(id) ?? 0) + 1, 'device no longer registered'))
        );
      }
      if (page.length === 0) continue;
    } else {
      let q = supabase
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth, user_id')
        .gt('id', after)
        .order('id')
        .limit(PAGE);
      if (n.type === 'personal') {
        if (!n.target_user_id) break;
        q = q.eq('user_id', n.target_user_id);
      }
      const { data, error } = await q;
      if (error) throw new Error(`push_subscriptions read failed: ${error.message}`);
      if (!data || data.length === 0) break;
      page = data;
      after = page[page.length - 1]!.id;
    }

    // Honour the saved preference for this notification type (e.g. general opt-out).
    let data = page;
    if (prefKey) {
      const userIds = [...new Set(page.map((s) => s.user_id).filter((id): id is string => id !== null))];
      const optedOutIds = userIds.length ? await optedOutUsers(supabase, userIds, prefKey) : new Set<string>();
      data = dropOptedOut(page, optedOutIds);
      optedOut += page.length - data.length;
    }

    const records: DeliveryRecord[] = [];
    // Bounded-concurrency worker pool over this page.
    let i = 0;
    const worker = async () => {
      while (i < data.length) {
        const sub = data[i++]!;
        const attempts = (prior.get(sub.id) ?? 0) + 1;
        if (Date.now() > deadline) {
          skipped++;
          records.push(record(n.id, sub.id, 'skipped', Math.max(1, prior.get(sub.id) ?? 0), 'time budget reached'));
          continue;
        }
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            options
          );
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

function record(notificationId: string, subscriptionId: string, status: DeliveryStatus, attempts: number, error: string | null): DeliveryRecord {
  return { notification_id: notificationId, subscription_id: subscriptionId, status, attempts, error, updated_at: new Date().toISOString() };
}

async function saveDeliveries(supabase: SupabaseClient<Database>, rows: DeliveryRecord[]): Promise<void> {
  for (let k = 0; k < rows.length; k += 500) {
    const { error } = await supabase
      .from('push_deliveries')
      .upsert(rows.slice(k, k + 500), { onConflict: 'notification_id,subscription_id' });
    // The push itself already went out; a failed record only weakens the report, so log and go on.
    if (error) console.error('push_deliveries write failed:', error.message);
  }
}
