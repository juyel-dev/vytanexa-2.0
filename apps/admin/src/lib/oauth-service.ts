/**
 * OAuth 2.1 authorization-server logic (ADR-0001) behind an `OAuthStore`, so the whole
 * protocol is unit-tested with an in-memory store and run in production on Supabase.
 * Pure: no framework imports. Endpoints/pages only translate HTTP <-> these functions.
 */
import {
  ACCESS_TTL_S, CODE_TTL_S, DEFAULT_DAILY_CAP, GRANT_MAX_DAYS, OAuthFailure, PREFIX, REFRESH_TTL_S, REQUEST_TTL_S,
  buildRedirect, canonicalResource, isValidChallenge, narrowScopes, newClientId, newNonce, parseScope, randomToken,
  redirectMatches, safeEqual, sha256Hex, validateRedirectUri, verifyPkce,
  type OAuthScope, type RedirectPolicy,
} from './oauth-core.ts';

// ------------------------------------------------------------------- store

export type ClientRow = { clientId: string; clientName: string; redirectUris: string[] };
export type AuthRequestRow = {
  id: string; clientId: string; redirectUri: string; scopes: OAuthScope[]; state: string | null;
  codeChallenge: string; resource: string; nonce: string; expiresAt: Date; consumedAt: Date | null;
};
export type CodeRow = {
  codeHash: string; grantId: string; clientId: string; redirectUri: string; codeChallenge: string;
  resource: string; expiresAt: Date; usedAt: Date | null;
};
export type GrantRow = {
  id: string; clientId: string; agentTokenId: string; resource: string; scopes: OAuthScope[];
  /** false once the underlying agent token is revoked/expired/inactive. */
  active: boolean;
};

export interface OAuthStore {
  createClient(c: ClientRow): Promise<void>;
  getClient(clientId: string): Promise<ClientRow | null>;
  countClientsSince(since: Date): Promise<number>;

  createAuthRequest(r: AuthRequestRow): Promise<void>;
  getAuthRequest(id: string): Promise<AuthRequestRow | null>;
  /** Atomically mark consumed; returns false if it was already consumed or expired. */
  consumeAuthRequest(id: string, now: Date): Promise<boolean>;

  /** Creates the agent_tokens row + oauth_grants row together. */
  createGrant(g: {
    clientId: string; clientName: string; adminId: string; scopes: OAuthScope[]; resource: string;
    dailyCap: number; expiresAt: Date;
  }): Promise<{ grantId: string; agentTokenId: string }>;
  getGrant(grantId: string): Promise<GrantRow | null>;
  /** Revoke the agent token and every oauth token of the grant. */
  revokeGrant(grantId: string): Promise<void>;

  insertCode(c: CodeRow): Promise<void>;
  /** Atomically mark used. 'used' = replay, 'none' = unknown. */
  consumeCode(codeHash: string, now: Date): Promise<{ status: 'ok'; code: CodeRow } | { status: 'used'; grantId: string } | { status: 'none' }>;

  insertToken(t: { tokenHash: string; kind: 'access' | 'refresh'; grantId: string; expiresAt: Date }): Promise<void>;
  /** Refresh tokens are single-use: atomically mark rotated. 'reused' = it was already rotated. */
  consumeRefresh(tokenHash: string, now: Date): Promise<{ status: 'ok'; grantId: string } | { status: 'reused'; grantId: string } | { status: 'none' }>;
  getAccess(tokenHash: string): Promise<{ grantId: string; expiresAt: Date; revoked: boolean } | null>;
  /** Which grant a token (access or refresh) belongs to, if any. */
  getTokenGrantId(tokenHash: string): Promise<string | null>;
}

export type Ctx = {
  store: OAuthStore;
  /** Canonical MCP resource URL, e.g. https://admin.example.com/api/mcp */
  resource: string;
  /** Issuer URL (origin of the admin app). */
  issuer: string;
  policy: RedirectPolicy;
  now?: () => Date;
};
const nowOf = (c: Ctx) => (c.now ? c.now() : new Date());
const addS = (d: Date, s: number) => new Date(d.getTime() + s * 1000);

// ---------------------------------------------------------- registration

export const MAX_CLIENTS_PER_HOUR = 60;

export async function registerClient(ctx: Ctx, body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 5 || uris.some((u) => typeof u !== 'string')) {
    throw new OAuthFailure('invalid_redirect_uri', 'redirect_uris must be 1-5 strings');
  }
  for (const u of uris as string[]) {
    const v = validateRedirectUri(u, ctx.policy);
    if (!v.ok) throw new OAuthFailure('invalid_redirect_uri', `redirect URI rejected: ${v.reason}`);
  }
  const method = b.token_endpoint_auth_method ?? 'none';
  if (method !== 'none') throw new OAuthFailure('invalid_client_metadata', 'only public clients (token_endpoint_auth_method=none) are supported');
  const grantTypes = b.grant_types;
  if (grantTypes !== undefined) {
    if (!Array.isArray(grantTypes) || grantTypes.some((g) => g !== 'authorization_code' && g !== 'refresh_token')) {
      throw new OAuthFailure('invalid_client_metadata', 'grant_types must be authorization_code and/or refresh_token');
    }
  }
  const rawName = typeof b.client_name === 'string' ? b.client_name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
  const clientName = (rawName || 'Unnamed client').slice(0, 80);

  const now = nowOf(ctx);
  if ((await ctx.store.countClientsSince(addS(now, -3600))) >= MAX_CLIENTS_PER_HOUR) {
    throw new OAuthFailure('server_error', 'registration temporarily unavailable', 429);
  }
  const clientId = newClientId();
  await ctx.store.createClient({ clientId, clientName, redirectUris: [...new Set(uris as string[])] });
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(now.getTime() / 1000),
    client_name: clientName,
    redirect_uris: [...new Set(uris as string[])],
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  };
}

// ------------------------------------------------------------ authorize

export type AuthorizeResult =
  | { kind: 'page_error'; message: string } // client/redirect untrusted: never redirect
  | { kind: 'redirect'; url: string } // error back to the (validated) client
  | { kind: 'consent'; requestId: string };

export async function beginAuthorization(ctx: Ctx, q: URLSearchParams): Promise<AuthorizeResult> {
  const clientId = q.get('client_id') ?? '';
  const client = clientId ? await ctx.store.getClient(clientId) : null;
  if (!client) return { kind: 'page_error', message: 'Unknown client.' };
  const redirectUri = q.get('redirect_uri') ?? (client.redirectUris.length === 1 ? client.redirectUris[0]! : '');
  if (!redirectUri || !redirectMatches(client.redirectUris, redirectUri)) {
    return { kind: 'page_error', message: 'The redirect URI does not match the client registration.' };
  }
  const state = q.get('state') ?? undefined;
  const fail = (error: string, description: string): AuthorizeResult => ({
    kind: 'redirect',
    url: buildRedirect(redirectUri, { error, error_description: description, state, iss: ctx.issuer }),
  });

  if (q.get('response_type') !== 'code') return fail('unsupported_response_type', 'response_type must be code');
  const challenge = q.get('code_challenge') ?? '';
  if (!isValidChallenge(challenge) || q.get('code_challenge_method') !== 'S256') {
    return fail('invalid_request', 'PKCE with code_challenge_method=S256 is required');
  }
  const wanted = q.get('resource');
  if (wanted !== null && canonicalResource(wanted) !== ctx.resource) return fail('invalid_target', 'unknown resource');
  const scopes = parseScope(q.get('scope'));
  if (!scopes) return fail('invalid_scope', 'unsupported scope');

  const now = nowOf(ctx);
  const id = crypto.randomUUID();
  await ctx.store.createAuthRequest({
    id, clientId, redirectUri, scopes, state: state ?? null, codeChallenge: challenge,
    resource: ctx.resource, nonce: newNonce(), expiresAt: addS(now, REQUEST_TTL_S), consumedAt: null,
  });
  return { kind: 'consent', requestId: id };
}

/** What the consent page shows. null = unknown, expired or already used. */
export async function loadConsent(ctx: Ctx, requestId: string) {
  const r = await ctx.store.getAuthRequest(requestId);
  if (!r || r.consumedAt || r.expiresAt <= nowOf(ctx)) return null;
  const client = await ctx.store.getClient(r.clientId);
  if (!client) return null;
  return {
    requestId: r.id, nonce: r.nonce, clientName: client.clientName, redirectUri: r.redirectUri,
    redirectHost: new URL(r.redirectUri).host, scopes: r.scopes,
  };
}

/** The admin's decision. `adminId` must come from a verified super_admin session. */
export async function completeAuthorization(
  ctx: Ctx,
  input: { requestId: string; nonce: string; adminId: string; approve: boolean; scopes: string[] }
): Promise<{ redirectUrl: string; grant?: { grantId: string; agentTokenId: string; clientName: string; scopes: OAuthScope[] } }> {
  const now = nowOf(ctx);
  const r = await ctx.store.getAuthRequest(input.requestId);
  if (!r || r.consumedAt || r.expiresAt <= now || !safeEqual(r.nonce, input.nonce)) {
    throw new OAuthFailure('invalid_request', 'This authorization request is invalid or has expired.');
  }
  if (!(await ctx.store.consumeAuthRequest(r.id, now))) {
    throw new OAuthFailure('invalid_request', 'This authorization request was already used.');
  }
  const client = await ctx.store.getClient(r.clientId);
  if (!client) throw new OAuthFailure('invalid_client', 'Unknown client.');

  const scopes = input.approve ? narrowScopes(r.scopes, input.scopes) : null;
  if (!scopes) {
    return { redirectUrl: buildRedirect(r.redirectUri, { error: 'access_denied', state: r.state ?? undefined, iss: ctx.issuer }) };
  }
  const { grantId, agentTokenId } = await ctx.store.createGrant({
    clientId: client.clientId, clientName: client.clientName, adminId: input.adminId, scopes,
    resource: r.resource, dailyCap: DEFAULT_DAILY_CAP, expiresAt: addS(now, GRANT_MAX_DAYS * 86_400),
  });
  const code = randomToken(PREFIX.code);
  await ctx.store.insertCode({
    codeHash: sha256Hex(code), grantId, clientId: client.clientId, redirectUri: r.redirectUri,
    codeChallenge: r.codeChallenge, resource: r.resource, expiresAt: addS(now, CODE_TTL_S), usedAt: null,
  });
  return {
    redirectUrl: buildRedirect(r.redirectUri, { code, state: r.state ?? undefined, iss: ctx.issuer }),
    grant: { grantId, agentTokenId, clientName: client.clientName, scopes },
  };
}

// ----------------------------------------------------------------- token

async function issue(ctx: Ctx, grant: GrantRow) {
  const now = nowOf(ctx);
  const access = randomToken(PREFIX.access);
  const refresh = randomToken(PREFIX.refresh);
  await ctx.store.insertToken({ tokenHash: sha256Hex(access), kind: 'access', grantId: grant.id, expiresAt: addS(now, ACCESS_TTL_S) });
  await ctx.store.insertToken({ tokenHash: sha256Hex(refresh), kind: 'refresh', grantId: grant.id, expiresAt: addS(now, REFRESH_TTL_S) });
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: grant.scopes.join(' ') };
}

export async function tokenEndpoint(ctx: Ctx, form: URLSearchParams) {
  const grantType = form.get('grant_type');
  const clientId = form.get('client_id') ?? '';
  const client = clientId ? await ctx.store.getClient(clientId) : null;
  if (!client) throw new OAuthFailure('invalid_client', 'Unknown client.', 401);
  const resource = form.get('resource');
  if (resource !== null && canonicalResource(resource) !== ctx.resource) throw new OAuthFailure('invalid_target', 'unknown resource');

  if (grantType === 'authorization_code') {
    const code = form.get('code') ?? '';
    const verifier = form.get('code_verifier') ?? '';
    if (!code || !verifier) throw new OAuthFailure('invalid_request', 'code and code_verifier are required');
    const res = await ctx.store.consumeCode(sha256Hex(code), nowOf(ctx));
    if (res.status === 'none') throw new OAuthFailure('invalid_grant', 'Invalid authorization code.');
    if (res.status === 'used') {
      await ctx.store.revokeGrant(res.grantId); // replay: assume the code leaked
      throw new OAuthFailure('invalid_grant', 'Authorization code already used.');
    }
    const c = res.code;
    if (c.expiresAt <= nowOf(ctx) || c.clientId !== clientId || c.redirectUri !== (form.get('redirect_uri') ?? c.redirectUri)) {
      throw new OAuthFailure('invalid_grant', 'Authorization code is expired or does not match this request.');
    }
    if (!verifyPkce(verifier, c.codeChallenge)) throw new OAuthFailure('invalid_grant', 'PKCE verification failed.');
    const grant = await ctx.store.getGrant(c.grantId);
    if (!grant || !grant.active) throw new OAuthFailure('invalid_grant', 'Grant is no longer active.');
    return issue(ctx, grant);
  }

  if (grantType === 'refresh_token') {
    const token = form.get('refresh_token') ?? '';
    if (!token.startsWith(PREFIX.refresh)) throw new OAuthFailure('invalid_grant', 'Invalid refresh token.');
    const res = await ctx.store.consumeRefresh(sha256Hex(token), nowOf(ctx));
    if (res.status === 'none') throw new OAuthFailure('invalid_grant', 'Invalid or expired refresh token.');
    if (res.status === 'reused') {
      await ctx.store.revokeGrant(res.grantId); // a rotated token came back: theft signal
      throw new OAuthFailure('invalid_grant', 'Refresh token was already used.');
    }
    const grant = await ctx.store.getGrant(res.grantId);
    if (!grant || !grant.active || grant.clientId !== clientId) throw new OAuthFailure('invalid_grant', 'Grant is no longer active.');
    const asked = form.get('scope');
    if (asked) {
      const parsed = parseScope(asked);
      if (!parsed || parsed.some((s) => !grant.scopes.includes(s))) throw new OAuthFailure('invalid_scope', 'Cannot widen the granted scope.');
    }
    return issue(ctx, grant);
  }

  throw new OAuthFailure('unsupported_grant_type', 'grant_type must be authorization_code or refresh_token');
}

// ----------------------------------------------------- resource server side

export type VerifiedOAuth = { grantId: string; agentTokenId: string; scopes: OAuthScope[] };

/** Resolve an OAuth access token to its grant. null = not a valid, live token for THIS resource. */
export async function verifyAccessToken(ctx: Ctx, token: string): Promise<VerifiedOAuth | null> {
  if (!token.startsWith(PREFIX.access)) return null;
  const row = await ctx.store.getAccess(sha256Hex(token));
  if (!row || row.revoked || row.expiresAt <= nowOf(ctx)) return null;
  const grant = await ctx.store.getGrant(row.grantId);
  if (!grant || !grant.active || grant.resource !== ctx.resource) return null;
  return { grantId: grant.id, agentTokenId: grant.agentTokenId, scopes: grant.scopes };
}

/** RFC 7009: always succeeds from the client's point of view. */
export async function revokeToken(ctx: Ctx, token: string, clientId: string): Promise<void> {
  const grantId = await ctx.store.getTokenGrantId(sha256Hex(token));
  if (!grantId) return;
  const grant = await ctx.store.getGrant(grantId);
  if (grant && grant.clientId === clientId) await ctx.store.revokeGrant(grant.id);
}
