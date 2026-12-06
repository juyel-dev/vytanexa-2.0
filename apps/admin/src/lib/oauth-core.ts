/**
 * OAuth 2.1 primitives for the remote MCP endpoint (ADR-0001). Pure: no I/O,
 * no framework imports, so it is unit-tested with `node --test` in CI.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const SCOPES = ['read', 'moderate', 'propose'] as const;
export type OAuthScope = (typeof SCOPES)[number];

export const ACCESS_TTL_S = 3600; // 1 h
export const REFRESH_TTL_S = 30 * 86_400; // 30 d, rotated on every use
export const CODE_TTL_S = 60;
export const REQUEST_TTL_S = 600; // consent must happen within 10 min
export const GRANT_MAX_DAYS = 90; // after this the admin must consent again
export const DEFAULT_DAILY_CAP = 200;

export const PREFIX = {
  client: 'vtx_cli_',
  access: 'vtx_oat_',
  refresh: 'vtx_ort_',
  code: 'vtx_oac_',
} as const;

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function randomToken(prefix: string): string {
  return `${prefix}${randomBytes(32).toString('hex')}`;
}

export function newClientId(): string {
  return `${PREFIX.client}${randomBytes(16).toString('hex')}`;
}

export function newNonce(): string {
  return randomBytes(16).toString('hex'); // 32 chars
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

// ---------------------------------------------------------------- resource

/** Canonical resource identifier: lowercase scheme+host, no fragment, no trailing slash. */
export function canonicalResource(input: string): string | null {
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    return null;
  }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.hash || u.username || u.password) return null;
  const path = u.pathname.replace(/\/+$/, '');
  return `${u.protocol}//${u.host}${path}`;
}

// ---------------------------------------------------------------- redirects

export function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

export type RedirectPolicy = { allowedHosts: string[] };

export const DEFAULT_REDIRECT_POLICY: RedirectPolicy = { allowedHosts: ['claude.ai'] };

export function redirectPolicyFromEnv(raw: string | undefined): RedirectPolicy {
  const extra = (raw ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return { allowedHosts: [...new Set([...DEFAULT_REDIRECT_POLICY.allowedHosts, ...extra])] };
}

/** A redirect URI may be registered only if https on an allowed host, or loopback http(s) (RFC 8252). */
export function validateRedirectUri(uri: string, policy: RedirectPolicy): { ok: true } | { ok: false; reason: string } {
  if (uri.length > 2000) return { ok: false, reason: 'too long' };
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return { ok: false, reason: 'not a URL' };
  }
  if (u.hash) return { ok: false, reason: 'fragment not allowed' };
  if (u.username || u.password) return { ok: false, reason: 'credentials not allowed' };
  if (isLoopbackHost(u.hostname)) {
    return u.protocol === 'http:' || u.protocol === 'https:' ? { ok: true } : { ok: false, reason: 'bad scheme' };
  }
  if (u.protocol !== 'https:') return { ok: false, reason: 'https required' };
  if (!policy.allowedHosts.includes(u.hostname.toLowerCase())) return { ok: false, reason: 'host not allowed' };
  return { ok: true };
}

/** Exact match; loopback registrations match any port (RFC 8252 §7.3). */
export function redirectMatches(registered: string[], requested: string): boolean {
  let req: URL;
  try {
    req = new URL(requested);
  } catch {
    return false;
  }
  return registered.some((r) => {
    if (r === requested) return true;
    let reg: URL;
    try {
      reg = new URL(r);
    } catch {
      return false;
    }
    return (
      isLoopbackHost(reg.hostname) &&
      reg.protocol === req.protocol &&
      reg.hostname === req.hostname &&
      reg.pathname === req.pathname &&
      reg.search === req.search
    );
  });
}

export function buildRedirect(base: string, params: Record<string, string | undefined>): string {
  const u = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
}

// ---------------------------------------------------------------------- PKCE

export function isValidChallenge(c: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(c);
}

export function pkceChallengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return safeEqual(pkceChallengeFor(verifier), challenge);
}

// -------------------------------------------------------------------- scopes

/** Space-separated scope string → known scopes. Unknown scope → null. Empty → least privilege. */
export function parseScope(raw: string | null | undefined): OAuthScope[] | null {
  const parts = (raw ?? '').split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ['read'];
  const out: OAuthScope[] = [];
  for (const p of parts) {
    if (p === 'offline_access') continue; // refresh tokens are always issued; not a resource scope
    if (!(SCOPES as readonly string[]).includes(p)) return null;
    if (!out.includes(p as OAuthScope)) out.push(p as OAuthScope);
  }
  return out.length ? out : ['read'];
}

/** The admin may only narrow what the client asked for; 'read' is always kept when anything is granted. */
export function narrowScopes(requested: OAuthScope[], approved: string[]): OAuthScope[] | null {
  const ok = requested.filter((s) => approved.includes(s));
  if (ok.length === 0) return null;
  return ok.includes('read') || !requested.includes('read') ? ok : ['read', ...ok];
}

// -------------------------------------------------------------------- errors

export type OAuthErrorCode =
  | 'invalid_request'
  | 'invalid_client'
  | 'invalid_grant'
  | 'invalid_scope'
  | 'invalid_target'
  | 'unauthorized_client'
  | 'unsupported_grant_type'
  | 'unsupported_response_type'
  | 'access_denied'
  | 'server_error'
  | 'invalid_redirect_uri'
  | 'invalid_client_metadata';

export class OAuthFailure extends Error {
  code: OAuthErrorCode;
  description: string;
  status: number;
  constructor(code: OAuthErrorCode, description: string, status = 400) {
    super(description);
    this.code = code;
    this.description = description;
    this.status = status;
  }
}
