/**
 * Server glue for the agent digest: load recent activity, run the pure
 * report/anomaly logic and send it to Telegram. Counts only — no bodies, no
 * personal data.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { approvalsLink, sendTelegram } from '@/lib/notify';
import { escapeHtml } from '@/lib/notify-format';
import { computeReport, detectAnomalies, formatReport, type ActionLite, type Anomaly, type Report } from '@/lib/agent-report';
import { utcDayStart } from '@/lib/agent-presets';

const DAY = 24 * 60 * 60 * 1000;
const MAX_ROWS = 5000;
const MAX_PENDING_PER_TOKEN = 50;

const COLS = 'token_id, operation, tier, mode, status, created_at, decided_at';

async function tokenNames(db: SupabaseClient): Promise<Map<string, string>> {
  const { data } = await db.from('agent_tokens').select('id, name');
  return new Map(((data ?? []) as { id: string; name: string }[]).map((t) => [t.id, t.name]));
}

export async function loadReport(db: SupabaseClient, days: number, now = new Date()): Promise<Report> {
  const since = new Date(now.getTime() - days * DAY).toISOString();
  const [{ data }, names] = await Promise.all([
    db.from('agent_actions').select(COLS).gte('created_at', since).order('created_at', { ascending: false }).limit(MAX_ROWS),
    tokenNames(db),
  ]);
  return computeReport((data ?? []) as ActionLite[], names);
}

export async function findAnomalies(db: SupabaseClient, now = new Date()): Promise<Anomaly[]> {
  const weekAgo = new Date(now.getTime() - 8 * DAY).toISOString();
  const dayAgo = now.getTime() - DAY;
  const [{ data }, names, { count: pending }, { data: usage }, { data: tokens }] = await Promise.all([
    db.from('agent_actions').select(COLS).gte('created_at', weekAgo).order('created_at', { ascending: false }).limit(MAX_ROWS),
    tokenNames(db),
    db.from('agent_actions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    db.from('agent_usage').select('token_id, actions').eq('day', utcDayStart(now).slice(0, 10)),
    db.from('agent_tokens').select('id, daily_action_cap').eq('is_active', true).is('revoked_at', null),
  ]);
  const rows = (data ?? []) as ActionLite[];
  const last24h = rows.filter((r) => Date.parse(r.created_at) >= dayAgo);
  const prior = rows.length - last24h.length;
  const caps = new Map(((tokens ?? []) as { id: string; daily_action_cap: number }[]).map((t) => [t.id, t.daily_action_cap]));
  return detectAnomalies({
    last24h,
    baselineDailyAvg: prior / 7,
    pendingNow: pending ?? 0,
    maxPending: MAX_PENDING_PER_TOKEN,
    tokenNames: names,
    usageToday: ((usage ?? []) as { token_id: string; actions: number }[])
      .filter((u) => caps.has(u.token_id))
      .map((u) => ({ tokenId: u.token_id, actions: u.actions, cap: caps.get(u.token_id)! })),
  });
}

function withLink(text: string): string {
  const url = approvalsLink();
  return url ? `${text}\n👉 <a href="${escapeHtml(url)}">এজেন্ট পেজ</a>` : text;
}

export async function sendWeeklyReport(db: SupabaseClient): Promise<boolean> {
  const report = await loadReport(db, 7);
  return sendTelegram(withLink(escapeHtml(formatReport(report, 7))));
}

export async function sendAnomalyAlert(anomalies: Anomaly[]): Promise<boolean> {
  if (anomalies.length === 0) return false;
  const text = ['⚠️ এজেন্ট কার্যকলাপে অস্বাভাবিকতা', ...anomalies.map((a) => `• ${a.message}`)].join('\n');
  return sendTelegram(withLink(escapeHtml(text)));
}
