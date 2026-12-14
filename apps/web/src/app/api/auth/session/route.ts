import { NextRequest, NextResponse } from 'next/server';
import {
  FIREBASE_SESSION_COOKIE,
  verifyFirebaseIdToken,
} from '@vytanexa/firebase/server';

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

/**
 * POST /api/auth/session — Verifies the client's Firebase ID token and stores it
 * in an HttpOnly cookie so SSR pages and Route Handlers can authenticate requests.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { idToken?: unknown } | null;
  const idToken = typeof body?.idToken === 'string' ? body.idToken : '';
  if (!idToken) {
    return NextResponse.json({ error: 'missing_token' }, { status: 400 });
  }

  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified) {
    return NextResponse.json({ error: 'invalid_token' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true, uid: verified.uid });
  response.cookies.set(FIREBASE_SESSION_COOKIE, idToken, {
    ...COOKIE_OPTIONS,
    maxAge: 60 * 60, // 1 hour (synced automatically via onIdTokenChanged)
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(FIREBASE_SESSION_COOKIE, '', {
    ...COOKIE_OPTIONS,
    maxAge: 0,
  });
  return response;
}
