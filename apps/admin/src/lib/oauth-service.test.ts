import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCESS_TTL_S, CODE_TTL_S, DEFAULT_REDIRECT_POLICY, OAuthFailure, pkceChallengeFor } from './oauth-core.ts';
import { MAX_CLIENTS_PER_HOUR, beginAuthorization, completeAuthorization, loadConsent, registerClient, revokeToken, tokenEndpoint, verifyAccessToken, type Ctx } from './oauth-service.ts';
import { MemoryStore } from './oauth-memory-store.testutil.ts';

const ISS = 'https://admin.test';
const RES = 'https://admin.test/api/mcp';
const CB = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

function setup() {
  const store = new MemoryStore();
  let t = Date.parse('2026-11-24T00:00:00Z');
  const clock = () => new Date(t);
  store.clock = clock;
  const ctx: Ctx = { store, resource: RES, issuer: ISS, policy: DEFAULT_REDIRECT_POLICY, now: clock };
  return { store, ctx, advance: (s: number) => (t += s * 1000) };
}

async function register(ctx: Ctx, redirect = CB) {
  const r = await registerClient(ctx, { client_name: 'Claude', redirect_uris: [redirect], token_endpoint_auth_method: 'none' });
  return r.client_id;
}

function authQuery(clientId: string, over: Record<string, string | null> = {}) {
  const q = new URLSearchParams({
    response_type: 'code', client_id: clientId, redirect_uri: CB, code_challenge: pkceChallengeFor(VERIFIER),
    code_challenge_method: 'S256', state: 'st-1', scope: 'read moderate propose', resource: RES,
  });
  for (const [k, v] of Object.entries(over)) v === null ? q.delete(k) : q.set(k, v);
  return q;
}

/** Runs register → authorize → consent(approve) and returns the code + ids. */
async function authorize(ctx: Ctx, clientId: string, scopes = ['read', 'moderate', 'propose']) {
  const a = await beginAuthorization(ctx, authQuery(clientId));
  assert.equal(a.kind, 'consent');
  const c = await loadConsent(ctx, (a as { requestId: string }).requestId);
  assert.ok(c);
  const { redirectUrl } = await completeAuthorization(ctx, { requestId: c.requestId, nonce: c.nonce, adminId: 'admin-1', approve: true, scopes });
  const u = new URL(redirectUrl);
  return { code: u.searchParams.get('code')!, url: u };
}

const exchange = (ctx: Ctx, clientId: string, code: string, over: Record<string, string> = {}) =>
  tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, code, redirect_uri: CB, code_verifier: VERIFIER, resource: RES, ...over }));

const failure = async (p: Promise<unknown>) => {
  try { await p; } catch (e) { if (e instanceof OAuthFailure) return e; throw e; }
  assert.fail('expected OAuthFailure');
};

test('happy path: register → authorize → consent → token → verify → refresh rotation', async () => {
  const { ctx, store } = setup();
  const clientId = await register(ctx);

  const { code, url } = await authorize(ctx, clientId);
  assert.equal(url.origin + url.pathname, CB);
  assert.equal(url.searchParams.get('state'), 'st-1');
  assert.equal(url.searchParams.get('iss'), ISS);

  const tok = await exchange(ctx, clientId, code);
  assert.equal(tok.token_type, 'Bearer');
  assert.equal(tok.expires_in, ACCESS_TTL_S);
  assert.equal(tok.scope, 'read moderate propose');

  const who = await verifyAccessToken(ctx, tok.access_token);
  assert.ok(who);
  assert.deepEqual(who.scopes, ['read', 'moderate', 'propose']);
  const grant = [...store.grants.values()][0]!;
  assert.equal(grant.adminId, 'admin-1');
  assert.equal(grant.dailyCap, 200);
  assert.equal(who.agentTokenId, grant.agentTokenId);

  const next = await tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: tok.refresh_token }));
  assert.notEqual(next.refresh_token, tok.refresh_token);
  assert.ok(await verifyAccessToken(ctx, next.access_token));

  // Presenting the rotated refresh token again = theft signal → whole grant dies.
  const reuse = await failure(tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: tok.refresh_token })));
  assert.equal(reuse.code, 'invalid_grant');
  assert.equal(await verifyAccessToken(ctx, next.access_token), null);
  assert.equal((await failure(tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: next.refresh_token })))).code, 'invalid_grant');
});

test('registration: validates redirects, public clients only, caps per hour', async () => {
  const { ctx, advance } = setup();
  assert.equal((await failure(registerClient(ctx, { redirect_uris: ['https://evil.example/cb'] }))).code, 'invalid_redirect_uri');
  assert.equal((await failure(registerClient(ctx, { redirect_uris: [] }))).code, 'invalid_redirect_uri');
  assert.equal((await failure(registerClient(ctx, { redirect_uris: [CB], token_endpoint_auth_method: 'client_secret_basic' }))).code, 'invalid_client_metadata');
  assert.equal((await failure(registerClient(ctx, { redirect_uris: [CB], grant_types: ['client_credentials'] }))).code, 'invalid_client_metadata');
  const ok = await registerClient(ctx, { redirect_uris: [CB, CB, 'http://localhost:1234/cb'], client_name: '  \u0007Evil\nName  '.padEnd(200, 'x') });
  assert.equal(ok.redirect_uris.length, 2);
  assert.ok(ok.client_name.length <= 80 && !/[\u0000-\u001f]/.test(ok.client_name));
  assert.match(ok.client_id, /^vtx_cli_[0-9a-f]{32}$/);
  for (let i = 0; i < MAX_CLIENTS_PER_HOUR - 1; i++) await register(ctx);
  assert.equal((await failure(register(ctx))).status, 429);
  advance(3601);
  await register(ctx); // window moved on
});

test('authorize: untrusted client/redirect never redirects; other errors redirect with state+iss', async () => {
  const { ctx } = setup();
  const clientId = await register(ctx);
  assert.deepEqual(await beginAuthorization(ctx, authQuery('vtx_cli_' + 'a'.repeat(32))), { kind: 'page_error', message: 'Unknown client.' });
  assert.equal((await beginAuthorization(ctx, authQuery(clientId, { redirect_uri: 'https://evil.example/cb' }))).kind, 'page_error');

  const cases: [Record<string, string | null>, string][] = [
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ code_challenge: null }, 'invalid_request'],
    [{ code_challenge_method: 'plain' }, 'invalid_request'],
    [{ code_challenge: 'short' }, 'invalid_request'],
    [{ resource: 'https://other.test/api/mcp' }, 'invalid_target'],
    [{ scope: 'read admin' }, 'invalid_scope'],
  ];
  for (const [over, error] of cases) {
    const r = await beginAuthorization(ctx, authQuery(clientId, over));
    assert.equal(r.kind, 'redirect', JSON.stringify(over));
    const u = new URL((r as { url: string }).url);
    assert.equal(u.searchParams.get('error'), error);
    assert.equal(u.searchParams.get('state'), 'st-1');
    assert.equal(u.searchParams.get('iss'), ISS);
    assert.equal(u.searchParams.get('code'), null);
  }
  // resource omitted → bound to this server; trailing slash/host case tolerated
  assert.equal((await beginAuthorization(ctx, authQuery(clientId, { resource: null }))).kind, 'consent');
  assert.equal((await beginAuthorization(ctx, authQuery(clientId, { resource: 'https://Admin.test/api/mcp/' }))).kind, 'consent');
});

test('consent: narrowing, deny, nonce, expiry, single use', async () => {
  const { ctx, store, advance } = setup();
  const clientId = await register(ctx);

  // narrowed to read only
  const { code } = await authorize(ctx, clientId, ['read']);
  assert.equal((await exchange(ctx, clientId, code)).scope, 'read');

  // deny
  const a = (await beginAuthorization(ctx, authQuery(clientId))) as { requestId: string };
  const c = (await loadConsent(ctx, a.requestId))!;
  assert.equal(c.redirectHost, 'claude.ai');
  const denied = await completeAuthorization(ctx, { requestId: c.requestId, nonce: c.nonce, adminId: 'x', approve: false, scopes: [] });
  const du = new URL(denied.redirectUrl);
  assert.equal(du.searchParams.get('error'), 'access_denied');
  assert.equal(du.searchParams.get('state'), 'st-1');
  assert.equal(store.grants.size, 1); // none created for the denial
  assert.equal(await loadConsent(ctx, a.requestId), null); // consumed

  // bad nonce does NOT consume; right nonce then works once
  const b = (await beginAuthorization(ctx, authQuery(clientId))) as { requestId: string };
  const cb = (await loadConsent(ctx, b.requestId))!;
  await failure(completeAuthorization(ctx, { requestId: b.requestId, nonce: 'x'.repeat(32), adminId: 'x', approve: true, scopes: ['read'] }));
  await completeAuthorization(ctx, { requestId: b.requestId, nonce: cb.nonce, adminId: 'x', approve: true, scopes: ['read'] });
  await failure(completeAuthorization(ctx, { requestId: b.requestId, nonce: cb.nonce, adminId: 'x', approve: true, scopes: ['read'] }));

  // expiry
  const d = (await beginAuthorization(ctx, authQuery(clientId))) as { requestId: string };
  const cd = (await loadConsent(ctx, d.requestId))!;
  advance(601);
  assert.equal(await loadConsent(ctx, d.requestId), null);
  await failure(completeAuthorization(ctx, { requestId: d.requestId, nonce: cd.nonce, adminId: 'x', approve: true, scopes: ['read'] }));

  // approving a scope set that doesn't intersect the request is a denial, never a widening
  const e = (await beginAuthorization(ctx, authQuery(clientId, { scope: 'read' }))) as { requestId: string };
  const ce = (await loadConsent(ctx, e.requestId))!;
  const r = await completeAuthorization(ctx, { requestId: e.requestId, nonce: ce.nonce, adminId: 'x', approve: true, scopes: ['moderate', 'propose'] });
  assert.equal(new URL(r.redirectUrl).searchParams.get('error'), 'access_denied');
});

test('token: PKCE, client binding, redirect binding, resource, expiry, replay', async () => {
  const { ctx, store, advance } = setup();
  const clientId = await register(ctx);
  const other = await register(ctx);

  let { code } = await authorize(ctx, clientId);
  assert.equal((await failure(exchange(ctx, clientId, code, { code_verifier: 'A'.repeat(43) }))).code, 'invalid_grant');

  ({ code } = await authorize(ctx, clientId));
  assert.equal((await failure(exchange(ctx, other, code))).code, 'invalid_grant'); // wrong client

  ({ code } = await authorize(ctx, clientId));
  assert.equal((await failure(exchange(ctx, clientId, code, { redirect_uri: 'https://claude.ai/other' }))).code, 'invalid_grant');

  ({ code } = await authorize(ctx, clientId));
  assert.equal((await failure(exchange(ctx, clientId, code, { resource: 'https://other.test/api/mcp' }))).code, 'invalid_target');

  ({ code } = await authorize(ctx, clientId));
  advance(CODE_TTL_S + 1);
  assert.equal((await failure(exchange(ctx, clientId, code))).code, 'invalid_grant');

  assert.equal((await failure(exchange(ctx, 'vtx_cli_' + 'b'.repeat(32), code))).code, 'invalid_client');
  assert.equal((await failure(tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'password', client_id: clientId })))).code, 'unsupported_grant_type');
  assert.equal((await failure(tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, code: 'x' })))).code, 'invalid_request');

  // replay of a successfully used code revokes what it produced
  ({ code } = await authorize(ctx, clientId));
  const tok = await exchange(ctx, clientId, code);
  assert.ok(await verifyAccessToken(ctx, tok.access_token));
  assert.equal((await failure(exchange(ctx, clientId, code))).code, 'invalid_grant');
  assert.equal(await verifyAccessToken(ctx, tok.access_token), null);
  assert.ok([...store.grants.values()].some((g) => g.revoked));
});

test('refresh: scope can only narrow; wrong client rejected; expiry', async () => {
  const { ctx, advance } = setup();
  const clientId = await register(ctx);
  const other = await register(ctx);
  const tok = await exchange(ctx, clientId, (await authorize(ctx, clientId, ['read'])).code);
  const form = (o: Record<string, string>) => new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: tok.refresh_token, ...o });

  assert.equal((await failure(tokenEndpoint(ctx, form({ scope: 'read moderate' })))).code, 'invalid_scope');
  // that failed attempt already rotated nothing? it consumed the token → use a fresh pair
  const tok2 = await exchange(ctx, clientId, (await authorize(ctx, clientId, ['read', 'moderate'])).code);
  assert.equal((await failure(tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: other, refresh_token: tok2.refresh_token })))).code, 'invalid_grant');

  const tok3 = await exchange(ctx, clientId, (await authorize(ctx, clientId)).code);
  advance(30 * 86_400 + 1);
  assert.equal((await failure(tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: tok3.refresh_token })))).code, 'invalid_grant');
  assert.equal((await failure(tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: 'vtx_agent_x' })))).code, 'invalid_grant');
});

test('verifyAccessToken: prefix, expiry, resource binding, revoked grant, grant lifetime', async () => {
  const { ctx, store, advance } = setup();
  const clientId = await register(ctx);
  const tok = await exchange(ctx, clientId, (await authorize(ctx, clientId)).code);

  assert.equal(await verifyAccessToken(ctx, 'vtx_agent_' + 'a'.repeat(64)), null); // a plain agent token is not an OAuth token
  assert.equal(await verifyAccessToken(ctx, tok.refresh_token), null); // refresh token is not an access token
  assert.ok(await verifyAccessToken(ctx, tok.access_token));

  // same store, different resource server → audience mismatch
  assert.equal(await verifyAccessToken({ ...ctx, resource: 'https://other.test/api/mcp' }, tok.access_token), null);

  advance(ACCESS_TTL_S + 1);
  assert.equal(await verifyAccessToken(ctx, tok.access_token), null);

  const fresh = await tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: tok.refresh_token }));
  assert.ok(await verifyAccessToken(ctx, fresh.access_token));
  [...store.grants.values()][0]!.revoked = true; // e.g. admin revoked the agent token
  assert.equal(await verifyAccessToken(ctx, fresh.access_token), null);
});

test('grant is capped at 90 days even if refresh tokens keep rotating', async () => {
  const { ctx, advance } = setup();
  const clientId = await register(ctx);
  let tok = await exchange(ctx, clientId, (await authorize(ctx, clientId)).code);
  for (let i = 0; i < 4; i++) { // day 20, 40, 60, 80
    advance(20 * 86_400);
    tok = await tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: tok.refresh_token }));
  }
  assert.ok(await verifyAccessToken(ctx, tok.access_token));
  advance(11 * 86_400); // > 90 days since consent
  assert.equal(await verifyAccessToken(ctx, tok.access_token), null);
  assert.equal((await failure(tokenEndpoint(ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: tok.refresh_token })))).code, 'invalid_grant');
});

test('revoke: only the owning client can revoke; unknown tokens are a silent no-op', async () => {
  const { ctx } = setup();
  const clientId = await register(ctx);
  const other = await register(ctx);
  const tok = await exchange(ctx, clientId, (await authorize(ctx, clientId)).code);

  await revokeToken(ctx, 'vtx_oat_' + 'f'.repeat(64), clientId); // unknown: no throw
  await revokeToken(ctx, tok.access_token, other);
  assert.ok(await verifyAccessToken(ctx, tok.access_token), 'another client must not be able to revoke it');
  await revokeToken(ctx, tok.refresh_token, clientId);
  assert.equal(await verifyAccessToken(ctx, tok.access_token), null);
});
