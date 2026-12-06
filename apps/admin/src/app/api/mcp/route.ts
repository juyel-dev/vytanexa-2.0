import 'server-only';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createAgentServer, type AgentMode } from '@vytanexa/agent-mcp';
import { requireAgent } from '@/lib/agent-auth';
import { inProcessApi } from '@/lib/agent-mcp-dispatch';
import { markMcpAudience } from '@/lib/agent-mcp-audience';
import { mcpResource } from '@/lib/oauth-env';
import { bearerChallenge } from '@/lib/oauth-metadata';

/**
 * Remote MCP endpoint (Streamable HTTP, stateless) for agents that cannot run
 * the stdio server. Same tools, same guards: each tool call runs the real
 * /api/agent/* handler in-process with the caller's own bearer token.
 *
 * Auth: `Authorization: Bearer <token>` where the token is either a static
 * `vtx_agent_...` token (OpenCode, Hermes, Claude Code, MCP Inspector) or an
 * OAuth access token `vtx_oat_...` issued by this app (Claude.ai / Desktop /
 * mobile connectors; see ADR-0001). A 401 carries the RFC 9728 challenge that
 * starts the OAuth flow.
 *
 * Tool surface follows the token: no moderate/propose scope → read-only tools.
 * `?mode=shadow|read_only` can only DOWNGRADE, never widen, what the token allows.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const json = (status: number, error: string) => Response.json({ error }, { status });

/** 401s must tell OAuth clients where to start (Claude ignores the flow without this header). */
function withChallenge(res: Response): Response {
  if (res.status !== 401) return res;
  const resource = mcpResource();
  if (!resource) return res;
  const headers = new Headers(res.headers);
  headers.set('www-authenticate', bearerChallenge(resource));
  return new Response(res.body, { status: 401, headers });
}

async function handle(request: Request): Promise<Response> {
  // Bearer-token API for non-browser clients: a browser Origin means a web page
  // is trying to reach it (CSRF / DNS rebinding), so refuse it outright.
  if (request.headers.get('origin')) return json(403, 'origin_not_allowed');

  // This endpoint is the audience OAuth tokens are bound to.
  markMcpAudience(request);
  const auth = await requireAgent(request, 'read');
  if ('error' in auth) return withChallenge(auth.error);

  let mode: AgentMode = auth.agent.scopes.some((s) => s === 'moderate' || s === 'propose') ? 'full' : 'read_only';
  const asked = new URL(request.url).searchParams.get('mode');
  if (asked === 'read_only') mode = 'read_only';
  else if (asked === 'shadow' && mode === 'full') mode = 'shadow';

  const api = inProcessApi(request.headers.get('authorization') ?? '', new URL(request.url).origin);
  const handler = createMcpHandler(() => createAgentServer({ api, mode }));
  try {
    return await handler.fetch(request);
  } finally {
    await handler.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
