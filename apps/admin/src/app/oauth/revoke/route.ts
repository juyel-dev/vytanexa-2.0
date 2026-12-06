import 'server-only';
import { oauthContext } from '@/lib/oauth-env';
import { disabled, oauthFailureResponse, oauthJson, preflight } from '@/lib/oauth-http';
import { revokeToken } from '@/lib/oauth-service';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** RFC 7009. Always 200 for a well-formed request, so token validity is not leaked. */
export async function POST(request: Request) {
  const ctx = oauthContext();
  if (!ctx) return disabled();
  try {
    const form = new URLSearchParams((await request.text()).slice(0, 10_000));
    const token = form.get('token');
    const clientId = form.get('client_id');
    if (!token || !clientId) return oauthJson({ error: 'invalid_request' }, 400);
    await revokeToken(ctx, token, clientId);
    return oauthJson({});
  } catch (e) {
    return oauthFailureResponse(e);
  }
}
