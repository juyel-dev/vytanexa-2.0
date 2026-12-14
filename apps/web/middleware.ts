import { NextResponse, type NextRequest } from 'next/server';

/**
 * Lightweight request pass-through. Firebase Auth automatically refreshes client
 * ID tokens via `onIdTokenChanged` and syncs the HttpOnly session cookie via `/api/auth/session`.
 */
export async function middleware(request: NextRequest) {
  return NextResponse.next({ request });
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icons/|brand/|manifest\\.webmanifest|sw\\.js|workbox-.*\\.js|swe-worker-.*\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
