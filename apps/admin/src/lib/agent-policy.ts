/**
 * Pure policy helpers for agent operations (no I/O, no `server-only`) so they
 * can be unit-tested with `npm test`. agent-operations.ts / agent-actions.ts
 * re-use these.
 */
import { createHash } from 'node:crypto';

export type OperationTier = 'standard' | 'high' | 'critical';
export type GrantMode = 'allow' | 'approve' | 'deny';

/** The subset of an Operation these helpers need. */
export type PolicyOperation = {
  id: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  route: string;
  tier: OperationTier;
  requiresId: boolean;
  forbiddenKeys?: string[];
  onlyKeys?: string[];
  /** Every key the body schema knows; anything else is rejected instead of silently dropped. */
  allowedKeys?: string[];
};

/** Deterministic JSON: sorted keys, `undefined` dropped. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

export function hashRequest(operation: string, id: string | undefined, body: unknown): string {
  return createHash('sha256').update(stableStringify({ operation, id: id ?? null, body: body ?? null })).digest('hex');
}

/** No grant -> approve (never allow). Critical can never be auto-allowed. */
export function effectiveMode(operation: Pick<PolicyOperation, 'tier'>, granted: GrantMode | undefined): GrantMode {
  const mode: GrantMode = granted ?? 'approve';
  if (mode === 'allow' && operation.tier === 'critical') return 'approve';
  return mode;
}

export function resolvePath(operation: Pick<PolicyOperation, 'requiresId' | 'route'>, id: string | undefined): string {
  return operation.requiresId ? operation.route.replace(':id', id ?? '') : operation.route;
}

export function validateBodyShape(operation: PolicyOperation, body: unknown): string | null {
  if (operation.method === 'DELETE') {
    return body === undefined || body === null ? null : 'This operation takes no body.';
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return 'body must be a JSON object.';
  const keys = Object.keys(body as Record<string, unknown>);
  const banned = keys.filter((k) => operation.forbiddenKeys?.includes(k));
  if (banned.length) return `Field(s) not allowed in ${operation.id}: ${banned.join(', ')}.`;
  if (operation.allowedKeys) {
    const unknown = keys.filter((k) => !operation.allowedKeys!.includes(k));
    if (unknown.length) return `Unknown field(s) for ${operation.id}: ${unknown.join(', ')}. Allowed: ${operation.allowedKeys.filter((k) => !operation.forbiddenKeys?.includes(k)).join(', ')}.`;
  }
  if (operation.onlyKeys) {
    const extra = keys.filter((k) => !operation.onlyKeys!.includes(k));
    if (extra.length || keys.length === 0) return `${operation.id} accepts only: ${operation.onlyKeys.join(', ')}.`;
  }
  return null;
}
