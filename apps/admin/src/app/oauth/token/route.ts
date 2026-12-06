import 'server-only';
import { oauthContext } from '@/lib/oauth-env';
import { disabled, oauthFailureResponse, oauthJson, preflight } from '@/lib/oauth-http';
import { OAuthFailure } from '@/lib/oauth-core';
import { tokenEndpoint } from '@/lib/oauth-service';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** RFC 6749 §3.2: application/x-www-form-urlencoded, both for the code exchange and refresh. */
export async function POST(request: Request) {
  const ctx = oauthContext();
  if (!ctx) return disabled();
  try {
    const type = request.headers.get('content-type') ?? '';
    if (!type.toLowerCase().startsWith('application/x-www-form-urlencoded')) {
      throw new OAuthFailure('invalid_request', 'Content-Type must be application/x-www-form-urlencoded');
    }
    const text = await request.text();
    if (text.length > 10_000) throw new OAuthFailure('invalid_request', 'body too large');
    return oauthJson(await tokenEndpoint(ctx, new URLSearchParams(text)));
  } catch (e) {
    return oauthFailureResponse(e);
  }
}
