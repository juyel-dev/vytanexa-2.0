import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { symptomCreateSchema, MAX_SLUG } from '@/lib/validations/symptoms';
import { autoSlug, slugify } from '@/lib/location-utils';
import { compactLocalized, dedupeIds, mergeTranslations } from '@/lib/symptoms';
import { categoriesExist, syncCategoryLinks } from '@/lib/symptoms-server';

/**
 * POST /api/admin/symptoms — create a symptom (#140).
 *
 * `requireRoleApi` (real 401/403) instead of `requireRole`, which redirects and makes fetch()
 * report a false success. Empty locale values are NOT stored (see compactLocalized): the
 * public site would render a blank string instead of falling back to Bengali.
 */
export async function POST(request: Request) {
  const gate = await requireRoleApi('admin');
  if ('error' in gate) return gate.error;
  const session = gate.session;

  const parsed = symptomCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  }
  const body = parsed.data;
  const supabase = createServiceRoleClient();

  const title = compactLocalized(body.title_translations);
  const slug = (body.slug?.trim() ? slugify(body.slug) : autoSlug(title.bn ?? '', title.en ?? '')).slice(0, MAX_SLUG).replace(/-+$/, '');
  if (!slug) return NextResponse.json({ error: 'একটি স্লাগ দরকার (শিরোনাম থেকে তৈরি করা যায়নি)' }, { status: 400 });

  // `symptoms.slug` is UNIQUE across ALL rows, so a deactivated symptom still owns its slug.
  const { data: clash } = await supabase.from('symptoms').select('id, deleted_at').eq('slug', slug).maybeSingle();
  if (clash) {
    return NextResponse.json(
      { error: `স্লাগ "${slug}" আগে থেকেই ব্যবহৃত${(clash as { deleted_at: string | null }).deleted_at ? ' (মুছে ফেলা একটি লক্ষণে)' : ''}` },
      { status: 409 }
    );
  }

  const categoryIds = dedupeIds(body.category_ids ?? []);
  if (!(await categoriesExist(supabase, categoryIds))) {
    return NextResponse.json({ error: 'নির্বাচিত বিভাগ পাওয়া যায়নি — পেজ রিফ্রেশ করুন' }, { status: 400 });
  }

  const { data: created, error } = await supabase
    .from('symptoms')
    .insert({
      slug,
      title_translations: mergeTranslations(null, title),
      description_translations: compactLocalized(body.description_translations ?? {}),
      cover_image_url: body.cover_image_url?.trim() || null,
      is_emergency: body.is_emergency ?? false,
      is_active: body.is_active ?? true,
      display_order: body.display_order ?? 0,
      common_causes_translations: body.common_causes_translations ?? [],
      when_to_see_doctor_translations: body.when_to_see_doctor_translations ?? [],
    })
    .select()
    .single();
  if (error?.code === '23505') {
    // Lost a race with another admin creating the same slug between the check above and the insert.
    return NextResponse.json({ error: `স্লাগ "${slug}" আগে থেকেই ব্যবহৃত` }, { status: 409 });
  }
  if (error || !created) {
    console.error('symptoms insert failed', error?.message);
    return NextResponse.json({ error: 'সংরক্ষণ করা যায়নি' }, { status: 500 });
  }

  const linkError = await syncCategoryLinks(supabase, created.id, categoryIds);
  await writeAudit(supabase, session.id, 'create', 'symptom', created.id, {
    after: { ...created, category_ids: linkError ? [] : categoryIds },
  });

  if (linkError) {
    console.error('symptom category sync failed', linkError);
    return NextResponse.json(
      { error: 'লক্ষণটি সংরক্ষিত হয়েছে, কিন্তু বিভাগ যুক্ত করা যায়নি — সম্পাদনা করে আবার চেষ্টা করুন', symptom_id: created.id },
      { status: 500 }
    );
  }
  return NextResponse.json({ symptom: created }, { status: 201 });
}
