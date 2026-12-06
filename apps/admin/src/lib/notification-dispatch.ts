import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import { sendPushForNotification, type PushResult } from '@/lib/web-push';
import { RETRY_COOLDOWN_MS } from '@/lib/push-report';

export type PushOutcome = PushResult | { error: string } | { alreadySent: true };

export type PushableNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  target_url: string | null;
  target_user_id: string | null;
};

/**
 * Sends Web Push for one notification exactly once. The row is claimed first
 * (`push_dispatched_at` set only while still null) so two overlapping callers, such as the
 * cron and an admin click, can never both send. The outcome is stored in `push_result`.
 * A failure is recorded, not retried automatically, to avoid duplicate alerts.
 */
export async function sendAndRecordPush(
  supabase: SupabaseClient<Database>,
  n: PushableNotification
): Promise<PushOutcome> {
  const { data: claimed, error: claimError } = await supabase
    .from('notifications')
    .update({ push_dispatched_at: new Date().toISOString() })
    .eq('id', n.id)
    .is('push_dispatched_at', null)
    .select('id');
  if (claimError) return { error: `claim failed: ${claimError.message}` };
  if (!claimed || claimed.length === 0) return { alreadySent: true };

  let outcome: PushResult | { error: string };
  try {
    outcome = await sendPushForNotification(supabase, n);
  } catch (err) {
    console.error('push fan-out failed:', err);
    outcome = { error: err instanceof Error ? err.message : 'push failed' };
  }
  await supabase
    .from('notifications')
    .update({ push_result: outcome as never })
    .eq('id', n.id);
  return outcome;
}

export type DispatchSummary = { due: number; sent: number; failed: number };

/** Sends push for scheduled broadcasts whose time has come. In-app visibility needs no dispatch. */
export async function dispatchDueNotifications(
  supabase: SupabaseClient<Database>,
  limit = 10
): Promise<DispatchSummary> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('notifications')
    .select('id, type, title, body, target_url, target_user_id')
    .in('type', ['general', 'emergency'])
    .eq('is_draft', false)
    .eq('is_active', true)
    .not('publish_at', 'is', null)
    .lte('publish_at', nowIso)
    .is('push_dispatched_at', null)
    .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
    .order('publish_at')
    .limit(limit);
  if (error) throw new Error(`dispatch query failed: ${error.message}`);

  const summary: DispatchSummary = { due: data?.length ?? 0, sent: 0, failed: 0 };
  for (const n of data ?? []) {
    const outcome = await sendAndRecordPush(supabase, n);
    if ('error' in outcome) summary.failed++;
    else summary.sent++;
  }
  return summary;
}

export type RetryOutcome = PushResult | { error: string } | { blocked: 'not_sent' | 'cooldown' | 'busy' };

/**
 * Re-sends only to devices that failed or were skipped (never to devices that already received it).
 * The attempt is claimed first through `push_retry_at` so two clicks can't run it twice at once.
 */
export async function retryPush(supabase: SupabaseClient<Database>, n: PushableNotification): Promise<RetryOutcome> {
  const cutoff = new Date(Date.now() - RETRY_COOLDOWN_MS).toISOString();
  const { data: row, error: readError } = await supabase
    .from('notifications')
    .select('push_dispatched_at')
    .eq('id', n.id)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!row?.push_dispatched_at) return { blocked: 'not_sent' };

  const { data: claimed, error: claimError } = await supabase
    .from('notifications')
    .update({ push_retry_at: new Date().toISOString() })
    .eq('id', n.id)
    .or(`push_retry_at.is.null,push_retry_at.lt.${cutoff}`)
    .select('id');
  if (claimError) return { error: `claim failed: ${claimError.message}` };
  if (!claimed || claimed.length === 0) return { blocked: 'cooldown' };

  try {
    const outcome = await sendPushForNotification(supabase, n, 'retry');
    await supabase.from('notifications').update({ push_result: outcome as never }).eq('id', n.id);
    return outcome;
  } catch (err) {
    console.error('push retry failed:', err);
    return { error: err instanceof Error ? err.message : 'retry failed' };
  }
}
