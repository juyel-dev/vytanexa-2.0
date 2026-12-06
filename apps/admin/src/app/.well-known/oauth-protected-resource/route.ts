import 'server-only';
import { oauthContext } from '@/lib/oauth-env';
import { disabled, oauthJson, preflight } from '@/lib/oauth-http';
import { protectedResourceMetadata } from '@/lib/oauth-metadata';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** RFC 9728 metadata for the MCP resource (also served at the path-inserted URL below). */
export async function GET() {
  const ctx = oauthContext();
  return ctx ? oauthJson(protectedResourceMetadata(ctx.resource, ctx.issuer), 200, 'public') : disabled();
}
