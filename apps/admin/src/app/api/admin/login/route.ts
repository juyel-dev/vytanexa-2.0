import 'server-only';
import { NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  verifyFirebaseIdToken,
} from '@vytanexa/firebase/server';
import { resolveAdminFromToken } from '@/lib/supabase/auth-verify';

/**
 * POST /api/admin/login — Verifies a Firebase ID token (from Google Sign-In),
 * confirms active operator authorization via custom claims / admin_users,
 * and sets the HttpOnly admin session cookie.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { idToken?: unknown } | null;
  const idToken = typeof body?.idToken === 'string' ? body.idToken : '';

  if (!idToken) {
    return NextResponse.json({ error: 'সাইন ইন টোকেন পাওয়া যায়নি' }, { status: 400 });
  }

  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified || !verified.emailVerified) {
    return NextResponse.json({ error: 'যাচাই করা গুগল অ্যাকাউন্ট প্রয়োজন' }, { status: 401 });
  }

  const adminSession = await resolveAdminFromToken(verified);
  if (!adminSession) {
    return NextResponse.json({ error: 'এই অ্যাকাউন্টে অ্যাক্সেস নেই' }, { status: 403 });
  }

  const response = NextResponse.json({ success: true, role: adminSession.role });
  response.cookies.set(ADMIN_SESSION_COOKIE, idToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60,
  });
  return response;
}
