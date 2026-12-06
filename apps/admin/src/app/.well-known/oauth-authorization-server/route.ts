import 'server-only';
import { oauthContext } from '@/lib/oauth-env';
import { disabled, oauthJson, preflight } from '@/lib/oauth-http';
import { authorizationServerMetadata } from '@/lib/oauth-metadata';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** RFC 8414 metadata. The issuer has no path, so this is the only well-known URL clients try. */
export async function GET() {
  const ctx = oauthContext();
  return ctx ? oauthJson(authorizationServerMetadata(ctx.issuer), 200, 'public') : disabled();
}
