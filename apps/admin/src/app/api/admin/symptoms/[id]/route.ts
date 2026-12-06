import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { symptomUpdateSchema, MAX_SLUG } from '@/lib/validations/symptoms';
import { slugify } from '@/lib/location-utils';
import { dedupeIds, mergeTranslations, planCategoryLinks } from '@/lib/symptoms';
import { categoriesExist, getCategoryLinkIds, syncCategoryLinks } from '@/lib/symptoms-server';

const idSchema = z.string().uuid();

/**
 * PATCH /api/admin/symptoms/[id] — partial update (#140). Only the fields present are written.
 *
 * There is deliberately NO hard delete: "removing" a symptom means `is_active: false`
 * (the public list, detail page and RLS all already filter on it), and it can be switched
 * back on. Translations are merged over what is stored: locales this editor does not manage
 * survive, and a cleared field is removed rather than stored as '' (which the web would
 * render as blank text). Last write wins if two admins edit the same symptom at once.
 */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const gate = await requireRoleApi('admin');
  if ('error' in gate) return gate.error;
  const session = gate.session;

  if (!idSchema.safeParse(params.id).success) return NextResponse.json({ error: 'অবৈধ আইডি' }, { status: 400 });
  const parsed = symptomUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  }
  const body = parsed.data;
  const supabase = createServiceRoleClient();

  const { data: existing } = await supabase.from('symptoms').select('*').eq('id', params.id).is('deleted_at', null).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'লক্ষণটি পাওয়া যায়নি — রিফ্রেশ করুন' }, { status: 404 });

  const updates: Record<string, unknown> = {};
  if (body.title_translations !== undefined) {
    updates.title_translations = mergeTranslations(existing.title_translations, body.title_translations);
  }
  if (body.description_translations !== undefined) {
    updates.description_translations = mergeTranslations(existing.description_translations, body.description_translations);
  }
  if (body.cover_image_url !== undefined) updates.cover_image_url = body.cover_image_url?.trim() || null;
  if (body.is_emergency !== undefined) updates.is_emergency = body.is_emergency;
  if (body.is_active !== undefined) updates.is_active = body.is_active;
  if (body.display_order !== undefined) updates.display_order = body.display_order;
  if (body.common_causes_translations !== undefined) updates.common_causes_translations = body.common_causes_translations;
  if (body.when_to_see_doctor_translations !== undefined) {
    updates.when_to_see_doctor_translations = body.when_to_see_doctor_translations;
  }

  if (body.slug !== undefined) {
    const slug = slugify(body.slug).slice(0, MAX_SLUG).replace(/-+$/, '');
    if (!slug) return NextResponse.json({ error: 'একটি স্লাগ দরকার' }, { status: 400 });
    if (slug !== existing.slug) {
      const { data: clash } = await supabase.from('symptoms').select('id').eq('slug', slug).neq('id', params.id).maybeSingle();
      if (clash) return NextResponse.json({ error: `স্লাগ "${slug}" আগে থেকেই ব্যবহৃত` }, { status: 409 });
      updates.slug = slug;
    }
  }

  let wantedLinks: string[] | null = null;
  let beforeLinks: string[] = [];
  if (body.category_ids !== undefined) {
    wantedLinks = dedupeIds(body.category_ids);
    if (!(await categoriesExist(supabase, wantedLinks))) {
      return NextResponse.json({ error: 'নির্বাচিত বিভাগ পাওয়া যায়নি — পেজ রিফ্রেশ করুন' }, { status: 400 });
    }
    beforeLinks = await getCategoryLinkIds(supabase, params.id);
  }
  const linksChanged = wantedLinks !== null && planCategoryLinks(beforeLinks, wantedLinks).changed;

  if (Object.keys(updates).length === 0 && !linksChanged) return NextResponse.json({ symptom: existing, unchanged: true });

  let updated = existing;
  if (Object.keys(updates).length > 0) {
    const { data, error } = await supabase
      .from('symptoms')
      .update(updates as never)
      .eq('id', params.id)
      .is('deleted_at', null)
      .select()
      .single();
    if (error?.code === '23505') {
      return NextResponse.json({ error: 'এই স্লাগ আগে থেকেই ব্যবহৃত' }, { status: 409 });
    }
    if (error || !data) {
      console.error('symptoms update failed', error?.message);
      return NextResponse.json({ error: 'সংরক্ষণ করা যায়নি' }, { status: 500 });
    }
    updated = data;
  }

  let linkError: string | null = null;
  if (linksChanged && wantedLinks) linkError = await syncCategoryLinks(supabase, params.id, wantedLinks);

  await writeAudit(supabase, session.id, 'update', 'symptom', params.id, {
    before: { ...existing, ...(wantedLinks ? { category_ids: beforeLinks } : {}) },
    after: { ...updated, ...(wantedLinks ? { category_ids: linkError ? beforeLinks : wantedLinks } : {}) },
  });

  if (linkError) {
    console.error('symptom category sync failed', linkError);
    return NextResponse.json(
      { error: 'বিভাগ-সংযোগ সংরক্ষণ করা যায়নি (বাকি পরিবর্তন সংরক্ষিত) — আবার চেষ্টা করুন' },
      { status: 500 }
    );
  }
  return NextResponse.json({ symptom: updated });
}
