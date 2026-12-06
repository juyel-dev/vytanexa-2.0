/** Retention for OAuth-linked connection records (owner-approved: 90 days after revoke/expiry). */
export const CONNECTION_RETENTION_DAYS = 90;

export interface GrantTokenRow {
  agent_token_id: string;
  agent_tokens: { revoked_at: string | null; expires_at: string | null } | { revoked_at: string | null; expires_at: string | null }[] | null;
}

/**
 * Token ids whose connection ended (revoked or expired) more than `days` ago and that have no
 * recorded agent_actions (that FK is RESTRICT, and action history must be kept).
 */
export function expiredConnectionTokenIds(rows: GrantTokenRow[], withActions: ReadonlySet<string>, now: Date, days = CONNECTION_RETENTION_DAYS): string[] {
  const cutoff = now.getTime() - days * 86_400_000;
  const ids = new Set<string>();
  for (const r of rows) {
    const t = Array.isArray(r.agent_tokens) ? r.agent_tokens[0] : r.agent_tokens;
    if (!t || withActions.has(r.agent_token_id)) continue;
    const ended = [t.revoked_at, t.expires_at].filter((x): x is string => !!x).map((x) => Date.parse(x)).filter((n) => !Number.isNaN(n));
    if (ended.length && Math.min(...ended) < cutoff) ids.add(r.agent_token_id);
  }
  return [...ids];
}
