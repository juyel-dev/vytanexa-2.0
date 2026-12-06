import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { footerSettingsSchema as schema } from '@/lib/validations/app-settings';

/**
 * POST /api/admin/app-settings/footer — super_admin only.
 * Maps to app_settings footer_links / social_links / contact_* + seo_defaults.tagline.
 */
export async function POST(request: Request) {
  const guard = await requireRoleApi('super_admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: before } = await supabase.from('app_settings').select('footer_links, social_links, contact_phone, contact_email, contact_whatsapp, seo_defaults').eq('id', 1).maybeSingle();

  const updates: Record<string, unknown> = { updated_by: session.id };
  if (parsed.data.footer_links !== undefined) updates.footer_links = parsed.data.footer_links as never;
  if (parsed.data.social_links !== undefined) updates.social_links = parsed.data.social_links as never;
  if (parsed.data.contact_phone !== undefined) updates.contact_phone = parsed.data.contact_phone || null;
  if (parsed.data.contact_email !== undefined) updates.contact_email = parsed.data.contact_email || null;
  if (parsed.data.contact_whatsapp !== undefined) updates.contact_whatsapp = parsed.data.contact_whatsapp || null;
  // tagline stored in seo_defaults.tagline (lightweight, no migration)
  if (parsed.data.tagline !== undefined) {
    const prevSeo = ((before as { seo_defaults?: Record<string, unknown> } | null)?.seo_defaults) ?? {};
    updates.seo_defaults = { ...prevSeo, tagline: parsed.data.tagline } as never;
  }

  const { error } = await supabase.from('app_settings').update(updates as never).eq('id', 1);
  if (error) return NextResponse.json({ error: 'সংরক্ষণ করা যায়নি: ' + error.message }, { status: 500 });

  const { data: after } = await supabase.from('app_settings').select('footer_links, social_links, contact_phone, contact_email, contact_whatsapp, seo_defaults').eq('id', 1).maybeSingle();
  await writeAudit(supabase, session.id, 'update', 'app_settings', '1', { before, after });

  return NextResponse.json({ ok: true, settings: after });
}
