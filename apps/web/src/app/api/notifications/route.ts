import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getNotifications } from '@/lib/queries/notifications';
import { parseCursor } from '@/lib/notification-paging';

/**
 * GET /api/notifications?before=<created_at>&beforeId=<id> — next page of the
 * notifications list (guests and signed-in users; RLS scopes personal items).
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const cursor = parseCursor(params.get('before'), params.get('beforeId'));
  if (!cursor) return NextResponse.json({ error: 'invalid cursor' }, { status: 400 });

  try {
    const result = await getNotifications(createClient(), cursor);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    console.error('notifications page failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
