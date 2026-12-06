import 'server-only';

/**
 * OAuth access tokens are audience-bound to the MCP endpoint (ADR-0001). Only
 * requests that entered through /api/mcp (and the in-process requests it builds
 * from them) are marked; requireAgent refuses OAuth tokens on anything else, so
 * a token can't be replayed against /api/agent/* directly.
 */
const marked = new WeakSet<Request>();

export function markMcpAudience<T extends Request>(request: T): T {
  marked.add(request);
  return request;
}

export function isMcpAudience(request: Request): boolean {
  return marked.has(request);
}
