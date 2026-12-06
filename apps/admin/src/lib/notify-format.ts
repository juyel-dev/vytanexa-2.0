/**
 * Pure formatting for approval notifications (no I/O, unit-testable).
 * Only non-sensitive fields are ever included: agent name, operation, tier,
 * the agent's (untrusted, escaped, truncated) summary and a link to the admin
 * approvals page. Never the request body or any personal data.
 */
export type PendingNotice = {
  agentName: string;
  operation: string;
  tier: 'standard' | 'high' | 'critical';
  summary: string | null;
  /** Number of pending actions after this one was queued. */
  pendingCount: number;
};

const TIER = { standard: '🟢 সাধারণ', high: '🟠 উচ্চ ঝুঁকি', critical: '🔴 ক্রিটিক্যাল' } as const;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** One line, no markup, bounded: agent-supplied text is untrusted. */
export function cleanText(s: string | null | undefined, max = 200): string {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function approvalsUrl(base: string | undefined | null): string | null {
  if (!base) return null;
  const withScheme = /^https?:\/\//i.test(base) ? base : `https://${base}`;
  try {
    const u = new URL('/agent', withScheme);
    return u.protocol === 'https:' || u.hostname === 'localhost' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function formatPendingMessage(n: PendingNotice, url: string | null): string {
  const lines = [
    `🤖 <b>অনুমোদনের অপেক্ষায়</b> — ${TIER[n.tier]}`,
    `এজেন্ট: <b>${escapeHtml(cleanText(n.agentName, 80))}</b>`,
    `কাজ: <code>${escapeHtml(cleanText(n.operation, 80))}</code>`,
  ];
  const summary = cleanText(n.summary);
  if (summary) lines.push(`“${escapeHtml(summary)}”`);
  if (n.pendingCount > 1) lines.push(`মোট অপেক্ষায়: ${n.pendingCount}`);
  if (url) lines.push(`👉 <a href="${escapeHtml(url)}">অনুমোদন পেজ খুলুন</a>`);
  return lines.join('\n');
}
