import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { themeSettingsSchema as schema } from '@/lib/validations/app-settings';

/**
 * POST /api/admin/app-settings/theme — publish logo/favicon.
 * Gate: super_admin. `theme_colors` intentionally dropped from this
 * schema (TODO.md Phase 8.1) — brand colors are code-level now, this
 * route only ever writes logo_url/favicon_url.
 */
export async function POST(request: Request) {
  const guard = await requireRoleApi('super_admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: before } = await supabase.from('app_settings').select('logo_url, favicon_url').eq('id', 1).maybeSingle();

  const updates: Record<string, unknown> = { updated_by: session.id };
  if (parsed.data.logo_url !== undefined) updates.logo_url = parsed.data.logo_url || null;
  if (parsed.data.favicon_url !== undefined) updates.favicon_url = parsed.data.favicon_url || null;

  const { error } = await supabase.from('app_settings').update(updates as never).eq('id', 1);
  if (error) return NextResponse.json({ error: 'সংরক্ষণ করা যায়নি: ' + error.message }, { status: 500 });

  const { data: after } = await supabase.from('app_settings').select('logo_url, favicon_url').eq('id', 1).maybeSingle();
  await writeAudit(supabase, session.id, 'publish', 'app_settings', '1', { before, after });

  return NextResponse.json({ ok: true, theme: after });
}
