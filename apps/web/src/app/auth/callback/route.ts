import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/**
 * OAuth (Google) return URL. Supabase redirects here with `?code=`; we exchange it for a
 * session server-side (PKCE) so the auth cookies are set on the redirect response, then send
 * the user on to `next`. Without this route nothing exchanged the code and no session existed.
 */
export const dynamic = 'force-dynamic';

/** Only same-site relative paths; blocks open redirects like //evil.com or /\evil.com. */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/account';
  return value;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const next = safeNext(searchParams.get('next'));

  const supabase = createClient();
  const failed = `${origin}/auth/login?error=oauth&returnUrl=${encodeURIComponent(next)}`;

  // A one-time code can be delivered twice (retry, double navigation). The first call signs the
  // user in; the second then fails even though they ARE signed in. Never show "did not complete"
  // to someone who already has a session.
  const alreadySignedIn = async () => !!(await supabase.auth.getUser()).data.user;

  if (searchParams.get('error') || !code) {
    return NextResponse.redirect((await alreadySignedIn()) ? `${origin}${next}` : failed);
  }
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect((await alreadySignedIn()) ? `${origin}${next}` : failed);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
