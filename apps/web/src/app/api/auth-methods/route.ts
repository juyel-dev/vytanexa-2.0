import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/auth-methods — Firebase Auth on the Spark plan uses Google Sign-In only
 * (Phone OTP requires a paid plan).
 */
export async function GET() {
  return NextResponse.json({
    phone: false,
    google: true,
  });
}
