import 'server-only';
import { markMcpAudience } from '@/lib/agent-mcp-audience';
import type { AgentApi, ApiResult } from '@vytanexa/agent-mcp';
import * as counts from '@/app/api/agent/counts/route';
import * as pending from '@/app/api/agent/pending/route';
import * as operations from '@/app/api/agent/operations/route';
import * as query from '@/app/api/agent/query/route';
import * as actions from '@/app/api/agent/actions/route';
import * as actionById from '@/app/api/agent/actions/[id]/route';
import * as actionCancel from '@/app/api/agent/actions/[id]/cancel/route';
import * as decide from '@/app/api/agent/decide/route';
import * as suggest from '@/app/api/agent/suggest/route';

type Handler = (req: Request, ctx: { params: { id: string } }) => Promise<Response>;
type Match = { handler: Handler; id: string };

const UUID = '[0-9a-fA-F-]{36}';

/** Only these exact routes are reachable from the MCP tools; anything else is a 404. */
function resolve(pathname: string, method: 'GET' | 'POST'): Match | null {
  const h = (m: Record<string, unknown>) => m[method] as Handler | undefined;
  const exact: Record<string, Record<string, unknown>> = {
    '/api/agent/counts': counts,
    '/api/agent/pending': pending,
    '/api/agent/operations': operations,
    '/api/agent/query': query,
    '/api/agent/actions': actions,
    '/api/agent/decide': decide,
    '/api/agent/suggest': suggest,
  };
  const mod = exact[pathname];
  if (mod) {
    const handler = h(mod);
    return handler ? { handler, id: '' } : null;
  }
  let m = new RegExp(`^/api/agent/actions/(${UUID})$`).exec(pathname);
  if (m) {
    const handler = h(actionById);
    return handler ? { handler, id: m[1]! } : null;
  }
  m = new RegExp(`^/api/agent/actions/(${UUID})/cancel$`).exec(pathname);
  if (m) {
    const handler = h(actionCancel);
    return handler ? { handler, id: m[1]! } : null;
  }
  return null;
}

/**
 * In-process equivalent of the stdio server's HTTP calls: invokes the real
 * /api/agent/* route handlers with the caller's own bearer token, so every
 * existing guard (token, scope, quota, grants, approvals, audit) applies
 * unchanged. No network hop and no second implementation of any rule.
 */
export function inProcessApi(authorization: string, origin: string): AgentApi {
  return async (path, body): Promise<ApiResult> => {
    const url = new URL(path, origin);
    const method = body === undefined ? 'GET' : 'POST';
    const match = resolve(url.pathname, method);
    if (!match) return { ok: false, status: 404, data: { error: 'not_found' } };

    const req = markMcpAudience(new Request(url, {
      method,
      headers: {
        authorization,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    const res = await match.handler(req, { params: { id: match.id } });
    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 500) };
    }
    return { ok: res.ok, status: res.status, data };
  };
}
