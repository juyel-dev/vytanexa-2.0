import 'server-only';
import { NextResponse } from 'next/server';
import { ADMIN_SESSION_COOKIE } from '@vytanexa/firebase/server';

/**
 * POST /api/admin/sign-out — Clears the HttpOnly Firebase admin session cookie.
 */
export async function POST() {
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set(ADMIN_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}