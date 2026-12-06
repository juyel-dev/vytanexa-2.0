/**
 * Pure analytics for agent activity: a period report and anomaly rules.
 * No I/O, no personal data: only counts, operation ids and token names.
 */
export type ActionLite = {
  token_id: string;
  operation: string;
  tier: 'standard' | 'high' | 'critical';
  mode: 'approve' | 'allow';
  status: string;
  created_at: string;
  decided_at: string | null;
};

export type TokenReport = { name: string; total: number; executed: number; declined: number; failed: number };

export type Report = {
  total: number;
  autoAllowed: number;
  approved: number;
  declined: number;
  failed: number;
  expired: number;
  pending: number;
  /** Human decisions only: approved / (approved + declined), null if none. */
  approvalRate: number | null;
  medianDecisionMinutes: number | null;
  topOperations: { operation: string; count: number }[];
  byToken: TokenReport[];
};

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function computeReport(rows: ActionLite[], tokenNames: Map<string, string>): Report {
  let autoAllowed = 0, approved = 0, declined = 0, failed = 0, expired = 0, pending = 0;
  const ops = new Map<string, number>();
  const tokens = new Map<string, TokenReport>();
  const waits: number[] = [];

  for (const r of rows) {
    ops.set(r.operation, (ops.get(r.operation) ?? 0) + 1);
    const t = tokens.get(r.token_id) ?? { name: tokenNames.get(r.token_id) ?? 'unknown', total: 0, executed: 0, declined: 0, failed: 0 };
    t.total += 1;

    if (r.mode === 'allow') autoAllowed += 1;
    if (r.status === 'executed') t.executed += 1;
    if (r.status === 'failed') { failed += 1; t.failed += 1; }
    if (r.status === 'declined') { declined += 1; t.declined += 1; }
    if (r.status === 'expired') expired += 1;
    if (r.status === 'pending') pending += 1;
    if (r.mode === 'approve' && (r.status === 'executed' || r.status === 'failed')) approved += 1;
    if (r.mode === 'approve' && r.decided_at && r.status !== 'pending') {
      const wait = (Date.parse(r.decided_at) - Date.parse(r.created_at)) / 60000;
      if (Number.isFinite(wait) && wait >= 0) waits.push(wait);
    }
    tokens.set(r.token_id, t);
  }

  const decided = approved + declined;
  return {
    total: rows.length,
    autoAllowed,
    approved,
    declined,
    failed,
    expired,
    pending,
    approvalRate: decided === 0 ? null : approved / decided,
    medianDecisionMinutes: median(waits),
    topOperations: Array.from(ops, ([operation, count]) => ({ operation, count })).sort((a, b) => b.count - a.count || a.operation.localeCompare(b.operation)).slice(0, 5),
    byToken: Array.from(tokens.values()).sort((a, b) => b.total - a.total),
  };
}

export type Anomaly = { code: 'spike' | 'repeated_declines' | 'high_failure_rate' | 'queue_near_cap' | 'quota_high'; message: string };

export type AnomalyInput = {
  /** Actions proposed in the last 24 hours. */
  last24h: ActionLite[];
  /** Average proposals per day over the preceding days. */
  baselineDailyAvg: number;
  pendingNow: number;
  maxPending: number;
  tokenNames: Map<string, string>;
  usageToday: { tokenId: string; actions: number; cap: number }[];
};

export function detectAnomalies(i: AnomalyInput): Anomaly[] {
  const out: Anomaly[] = [];
  const n = i.last24h.length;
  if (n >= 15 && n > 3 * Math.max(i.baselineDailyAvg, 1)) {
    out.push({ code: 'spike', message: `গত ২৪ ঘণ্টায় ${n}টি প্রস্তাব (স্বাভাবিক গড় ≈ ${Math.round(i.baselineDailyAvg)})` });
  }

  const per = new Map<string, { declined: number; failed: number; ran: number }>();
  for (const r of i.last24h) {
    const e = per.get(r.token_id) ?? { declined: 0, failed: 0, ran: 0 };
    if (r.status === 'declined') e.declined += 1;
    if (r.status === 'failed') { e.failed += 1; e.ran += 1; }
    if (r.status === 'executed') e.ran += 1;
    per.set(r.token_id, e);
  }
  for (const [id, e] of per) {
    const name = i.tokenNames.get(id) ?? 'unknown';
    if (e.declined >= 5) out.push({ code: 'repeated_declines', message: `${name}: ২৪ ঘণ্টায় ${e.declined}টি প্রস্তাব প্রত্যাখ্যাত হয়েছে` });
    if (e.ran >= 5 && e.failed / e.ran >= 0.5) out.push({ code: 'high_failure_rate', message: `${name}: ${e.ran}টির মধ্যে ${e.failed}টি কাজ ব্যর্থ` });
  }

  if (i.pendingNow >= Math.floor(i.maxPending * 0.8)) {
    out.push({ code: 'queue_near_cap', message: `অনুমোদনের লাইনে ${i.pendingNow}টি জমে আছে (সীমা ${i.maxPending})` });
  }
  for (const u of i.usageToday) {
    if (u.cap > 0 && u.actions >= u.cap * 0.8) {
      out.push({ code: 'quota_high', message: `${i.tokenNames.get(u.tokenId) ?? 'unknown'}: আজকের সীমার ${u.actions}/${u.cap} ব্যবহৃত` });
    }
  }
  return out;
}

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
const mins = (x: number | null) => (x === null ? '—' : x < 1 ? '<১ মিনিট' : `${Math.round(x)} মিনিট`);

/** Plain text (caller escapes for the channel). */
export function formatReport(r: Report, days: number): string {
  const lines = [
    `📊 এজেন্ট রিপোর্ট — গত ${days} দিন`,
    `মোট প্রস্তাব: ${r.total} (অটো ${r.autoAllowed})`,
    `অনুমোদিত ${r.approved} · প্রত্যাখ্যাত ${r.declined} · ব্যর্থ ${r.failed} · মেয়াদ শেষ ${r.expired} · অপেক্ষায় ${r.pending}`,
    `অনুমোদনের হার: ${pct(r.approvalRate)} · সিদ্ধান্তে গড় সময় (median): ${mins(r.medianDecisionMinutes)}`,
  ];
  if (r.topOperations.length) lines.push(`সবচেয়ে বেশি: ${r.topOperations.map((o) => `${o.operation} ×${o.count}`).join(', ')}`);
  for (const t of r.byToken.slice(0, 5)) lines.push(`• ${t.name}: ${t.total}টি (সম্পন্ন ${t.executed}, প্রত্যাখ্যাত ${t.declined}, ব্যর্থ ${t.failed})`);
  return lines.join('\n');
}
