import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/current-user';
import { getRecentUnreadCandidateIds } from '@/lib/queries/notifications';

/**
 * GET /api/notifications/unread — ids of recent notifications the caller may still
 * have unread. Signed-in: already minus their server-side reads. Guest: all recent ids;
 * the browser subtracts its localStorage read-state (`signedIn: false` says to do so).
 */
export async function GET() {
  const supabase = createClient();
  const currentUser = await getCurrentUser(supabase);
  try {
    const ids = await getRecentUnreadCandidateIds(supabase, currentUser?.authUser.id ?? null);
    return NextResponse.json(
      { signedIn: !!currentUser, ids },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    console.error('unread ids failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
