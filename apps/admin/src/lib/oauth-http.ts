import 'server-only';
import { OAuthFailure } from './oauth-core.ts';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization, mcp-protocol-version',
  'access-control-max-age': '600',
} as const;

const NO_STORE = { 'cache-control': 'no-store', pragma: 'no-cache' } as const;

/** JSON for token/registration responses: never cached, readable cross-origin (public clients, no cookies). */
export function oauthJson(body: unknown, status = 200, cache: 'no-store' | 'public' = 'no-store'): Response {
  return Response.json(body, {
    status,
    headers: { ...CORS, ...(cache === 'no-store' ? NO_STORE : { 'cache-control': 'public, max-age=300' }) },
  });
}

export const preflight = () => new Response(null, { status: 204, headers: CORS });

export function oauthFailureResponse(e: unknown): Response {
  if (e instanceof OAuthFailure) {
    const headers: Record<string, string> = e.status === 401 ? { 'www-authenticate': 'Basic realm="oauth"' } : {};
    return Response.json({ error: e.code, error_description: e.description }, { status: e.status, headers: { ...CORS, ...NO_STORE, ...headers } });
  }
  console.error('[oauth] unexpected error:', e instanceof Error ? e.message : e);
  return Response.json({ error: 'server_error' }, { status: 500, headers: { ...CORS, ...NO_STORE } });
}

export const disabled = () => Response.json({ error: 'agent_api_disabled' }, { status: 503, headers: { ...CORS, ...NO_STORE } });
