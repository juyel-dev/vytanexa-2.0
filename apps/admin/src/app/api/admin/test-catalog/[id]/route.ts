import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { testUpdateSchema } from '@/lib/validations/test-catalog';

const idSchema = z.string().uuid();

/**
 * PATCH /api/admin/test-catalog/[id] — partial update (#143): names, aliases, category,
 * active / popular flags, display order. Only the fields present are written.
 *
 * No hard delete: "retire" means `is_active: false` (hospital services keep their key; the
 * public search already ignores inactive tests) and it can be switched back on.
 * `canonical_key` is immutable because hospital services reference it. Last write wins.
 */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const gate = await requireRoleApi('admin');
  if ('error' in gate) return gate.error;

  if (!idSchema.safeParse(params.id).success) return NextResponse.json({ error: 'অবৈধ আইডি' }, { status: 400 });
  const parsed = testUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  const body = parsed.data;
  const supabase = createServiceRoleClient();

  const { data: existing } = await supabase.from('test_catalog').select('*').eq('id', params.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'টেস্টটি পাওয়া যায়নি — রিফ্রেশ করুন' }, { status: 404 });

  const updates: Record<string, unknown> = {};
  if (body.name_translations !== undefined) updates.name_translations = body.name_translations;
  if (body.aliases !== undefined) updates.aliases = body.aliases;
  if (body.category !== undefined) updates.category = body.category || null;
  if (body.is_active !== undefined) updates.is_active = body.is_active;
  if (body.is_popular !== undefined) updates.is_popular = body.is_popular;
  if (body.display_order !== undefined) updates.display_order = body.display_order;
  if (Object.keys(updates).length === 0) return NextResponse.json({ test: existing, unchanged: true });

  const { data: updated, error } = await supabase
    .from('test_catalog')
    .update(updates as never)
    .eq('id', params.id)
    .select()
    .single();
  if (error || !updated) {
    console.error('test_catalog update failed', error?.message);
    return NextResponse.json({ error: 'সংরক্ষণ করা যায়নি' }, { status: 500 });
  }

  await writeAudit(supabase, gate.session.id, 'update', 'test_catalog', params.id, { before: existing, after: updated });
  return NextResponse.json({ test: updated });
}
