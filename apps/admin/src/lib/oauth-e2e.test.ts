/**
 * End-to-end: the REAL MCP client SDK (v2) connects to a server built from our OAuth service,
 * metadata documents and the shared agent tools. Exercises what Claude does: 401 challenge →
 * RFC 9728 → RFC 8414 → DCR → PKCE authorize → consent → token → authenticated MCP calls →
 * refresh → revoke. The fetch router below mirrors the route handlers 1:1 (they only translate HTTP).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, StreamableHTTPClientTransport, UnauthorizedError } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createAgentServer } from '@vytanexa/agent-mcp';
import { DEFAULT_REDIRECT_POLICY, OAuthFailure } from './oauth-core.ts';
import { authorizationServerMetadata, bearerChallenge, protectedResourceMetadata } from './oauth-metadata.ts';
import { beginAuthorization, completeAuthorization, loadConsent, registerClient, tokenEndpoint, verifyAccessToken, type Ctx } from './oauth-service.ts';
import { MemoryStore } from './oauth-memory-store.testutil.ts';

const ISS = 'https://admin.test';
const RES = `${ISS}/api/mcp`;
const CB = 'https://claude.ai/api/mcp/auth_callback';

function makeServer() {
  const store = new MemoryStore();
  const ctx: Ctx = { store, resource: RES, issuer: ISS, policy: DEFAULT_REDIRECT_POLICY };
  const seenAuth: string[] = [];
  const apiCalls: string[] = [];
  const json = (b: unknown, status = 200) => Response.json(b, { status });
  const fail = (e: unknown) => (e instanceof OAuthFailure ? json({ error: e.code, error_description: e.description }, e.status) : json({ error: 'server_error' }, 500));

  const fetcher = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init);
    const u = new URL(req.url);
    try {
      if (u.pathname === '/.well-known/oauth-protected-resource/api/mcp') return json(protectedResourceMetadata(RES, ISS));
      if (u.pathname === '/.well-known/oauth-authorization-server') return json(authorizationServerMetadata(ISS));
      if (u.pathname === '/oauth/register') return json(await registerClient(ctx, await req.json()), 201);
      if (u.pathname === '/oauth/token') return json(await tokenEndpoint(ctx, new URLSearchParams(await req.text())));
      if (u.pathname === '/api/mcp') {
        const bearer = /^Bearer (\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
        seenAuth.push(bearer ? 'bearer' : 'none');
        const who = bearer ? await verifyAccessToken(ctx, bearer) : null;
        if (!who) {
          return new Response(JSON.stringify({ error: 'unauthorized' }), {
            status: 401,
            headers: { 'content-type': 'application/json', 'www-authenticate': bearerChallenge(RES) },
          });
        }
        const handler = createMcpHandler(() =>
          createAgentServer({
            mode: who.scopes.includes('moderate') || who.scopes.includes('propose') ? 'full' : 'read_only',
            api: async (path) => { apiCalls.push(path); return { ok: true, status: 200, data: { reviews: 3, questions: 1, reports: 0 } }; },
          })
        );
        try { return await handler.fetch(req); } finally { await handler.close(); }
      }
      return json({ error: 'not_found' }, 404);
    } catch (e) {
      return fail(e);
    }
  };
  return { store, ctx, fetcher, seenAuth, apiCalls };
}

/** What Claude's connector does, as an OAuthClientProvider. `authorize` simulates the human on the consent page. */
function makeProvider(srv: ReturnType<typeof makeServer>, approve: { scopes: string[]; deny?: boolean }) {
  let info: unknown, tokens: unknown, verifier = '', discovery: unknown, redirect: URL | undefined;
  return {
    get redirectUrl() { return CB; },
    get clientMetadata() {
      return { client_name: 'Claude', redirect_uris: [CB], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' };
    },
    clientInformation: () => info as never,
    saveClientInformation: (i: unknown) => { info = i; },
    tokens: () => tokens as never,
    saveTokens: (t: unknown) => { tokens = t; },
    redirectToAuthorization: (url: URL) => { redirect = url; },
    saveCodeVerifier: (v: string) => { verifier = v; },
    codeVerifier: () => verifier,
    state: () => 'state-123',
    saveDiscoveryState: (d: unknown) => { discovery = d; },
    discoveryState: () => discovery as never,
    peek: () => ({ tokens: tokens as { access_token: string; refresh_token: string; scope?: string } | undefined, info: info as { client_id: string } | undefined }),
    /** The browser leg: /oauth/authorize → consent page → decision → callback params. */
    async authorize(): Promise<URLSearchParams> {
      assert.ok(redirect, 'client should have been sent to the authorization endpoint');
      assert.equal(redirect.origin + redirect.pathname, `${ISS}/oauth/authorize`);
      const a = await beginAuthorization(srv.ctx, redirect.searchParams);
      assert.equal(a.kind, 'consent');
      const c = (await loadConsent(srv.ctx, (a as { requestId: string }).requestId))!;
      const done = await completeAuthorization(srv.ctx, { requestId: c.requestId, nonce: c.nonce, adminId: 'admin-1', approve: !approve.deny, scopes: approve.scopes });
      return new URL(done.redirectUrl).searchParams;
    },
  };
}

const newClient = () => new Client({ name: 'claude-ai-sim', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });

test('full OAuth connect → tools → refresh, as Claude would', async () => {
  const srv = makeServer();
  const provider = makeProvider(srv, { scopes: ['read', 'moderate', 'propose'] });
  const transport = new StreamableHTTPClientTransport(new URL(RES), { authProvider: provider as never, fetch: srv.fetcher });

  // 1. Unauthenticated connect triggers the whole discovery/registration dance and a redirect.
  await assert.rejects(() => newClient().connect(transport), (e) => e instanceof UnauthorizedError);
  const { info } = provider.peek();
  assert.match(info!.client_id, /^vtx_cli_[0-9a-f]{32}$/, 'client was registered through DCR');
  assert.equal(srv.store.clients.size, 1);

  // 2. Human approves; the SDK validates `iss` + state and swaps the code (PKCE S256) for tokens.
  const callback = await provider.authorize();
  assert.equal(callback.get('iss'), ISS);
  assert.equal(callback.get('state'), 'state-123');
  await transport.finishAuth(callback);
  const t = provider.peek().tokens!;
  assert.match(t.access_token, /^vtx_oat_/);
  assert.match(t.refresh_token, /^vtx_ort_/);
  assert.equal(t.scope, 'read moderate propose');

  // 3. Authenticated MCP session: full tool set, and a call that reaches the agent API.
  const client = newClient();
  await client.connect(new StreamableHTTPClientTransport(new URL(RES), { authProvider: provider as never, fetch: srv.fetcher }));
  const names = (await client.listTools()).tools.map((x) => x.name);
  assert.ok(names.includes('propose_action') && names.includes('get_pending_counts'));
  const r = await client.callTool({ name: 'get_pending_counts', arguments: {} });
  assert.ok(!r.isError);
  assert.deepEqual(srv.apiCalls, ['/api/agent/counts']);
  await client.close();

  // 4. Access token expires → the SDK refreshes on its own; the old refresh token is dead afterwards.
  const grant = [...srv.store.grants.values()][0]!;
  const oldRefresh = t.refresh_token;
  for (const tok of srv.store.tokens.values()) if (tok.kind === 'access') tok.expiresAt = new Date(Date.now() - 1000);
  const client2 = newClient();
  await client2.connect(new StreamableHTTPClientTransport(new URL(RES), { authProvider: provider as never, fetch: srv.fetcher }));
  assert.ok((await client2.listTools()).tools.length > 0);
  await client2.close();
  assert.notEqual(provider.peek().tokens!.refresh_token, oldRefresh, 'refresh token rotated');
  await assert.rejects(
    () => tokenEndpoint(srv.ctx, new URLSearchParams({ grant_type: 'refresh_token', client_id: info!.client_id, refresh_token: oldRefresh })),
    (e) => e instanceof OAuthFailure && e.code === 'invalid_grant'
  );

  // 5. Replaying the old refresh token revoked the grant (theft response): the connection is dead.
  assert.equal([...srv.store.grants.values()][0]!.revoked, true);
  assert.equal(grant.revoked, true);
  assert.equal(await verifyAccessToken(srv.ctx, provider.peek().tokens!.access_token), null);
});

test('read-only consent yields a read-only tool surface', async () => {
  const srv = makeServer();
  const provider = makeProvider(srv, { scopes: ['read'] });
  const transport = new StreamableHTTPClientTransport(new URL(RES), { authProvider: provider as never, fetch: srv.fetcher });
  await assert.rejects(() => newClient().connect(transport), (e) => e instanceof UnauthorizedError);
  await transport.finishAuth(await provider.authorize());
  assert.equal(provider.peek().tokens!.scope, 'read');

  const client = newClient();
  await client.connect(new StreamableHTTPClientTransport(new URL(RES), { authProvider: provider as never, fetch: srv.fetcher }));
  const names = (await client.listTools()).tools.map((x) => x.name);
  assert.ok(!names.includes('propose_action') && !names.includes('apply_decision') && !names.includes('suggest_moderation'));
  await client.close();
});

test('denied consent never produces tokens', async () => {
  const srv = makeServer();
  const provider = makeProvider(srv, { scopes: [], deny: true });
  const transport = new StreamableHTTPClientTransport(new URL(RES), { authProvider: provider as never, fetch: srv.fetcher });
  await assert.rejects(() => newClient().connect(transport), (e) => e instanceof UnauthorizedError);
  const params = await provider.authorize();
  assert.equal(params.get('error'), 'access_denied');
  assert.equal(params.get('code'), null);
  assert.equal(srv.store.grants.size, 0);
  assert.equal(srv.store.tokens.size, 0);
});

test('static (non-OAuth) bearer is rejected with a challenge pointing at the metadata', async () => {
  const srv = makeServer();
  const res = await srv.fetcher(RES, { method: 'POST', headers: { authorization: 'Bearer nope', 'content-type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('www-authenticate'), bearerChallenge(RES));
});
