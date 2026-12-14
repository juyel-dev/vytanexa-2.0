import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return '/account';
  }
  return value;
}

/**
 * Legacy OAuth callback route kept as a safe redirect; Firebase Auth uses
 * `signInWithPopup` on `/auth/login` and syncs `/api/auth/session`.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get('next'));
  if (searchParams.get('error')) {
    return NextResponse.redirect(
      `${origin}/auth/login?error=oauth&returnUrl=${encodeURIComponent(next)}`
    );
  }
  return NextResponse.redirect(`${origin}${next}`);
}
