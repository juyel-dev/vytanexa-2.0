import { NextResponse } from 'next/server';
import { FIREBASE_SESSION_COOKIE } from '@vytanexa/firebase/server';

/**
 * POST /api/auth/signout — Clears the HttpOnly Firebase session cookie server-side.
 * Client components also call `signOut(auth)` from `@vytanexa/firebase`.
 */
export async function POST() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(FIREBASE_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
