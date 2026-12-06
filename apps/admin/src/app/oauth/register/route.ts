import 'server-only';
import { oauthContext } from '@/lib/oauth-env';
import { disabled, oauthFailureResponse, oauthJson, preflight } from '@/lib/oauth-http';
import { registerClient } from '@/lib/oauth-service';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** RFC 7591 Dynamic Client Registration — public clients only, redirect URIs validated against the policy. */
export async function POST(request: Request) {
  const ctx = oauthContext();
  if (!ctx) return disabled();
  try {
    const text = await request.text();
    if (text.length > 10_000) return oauthJson({ error: 'invalid_client_metadata', error_description: 'body too large' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return oauthJson({ error: 'invalid_client_metadata', error_description: 'body must be JSON' }, 400);
    }
    return oauthJson(await registerClient(ctx, body), 201);
  } catch (e) {
    return oauthFailureResponse(e);
  }
}
