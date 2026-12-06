import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { SymptomsManager, type CategoryOption, type SymptomRow } from '@/components/symptoms/SymptomsManager';

export const dynamic = 'force-dynamic';

/**
 * Symptoms manager (#140). The public Symptoms list/detail pages (apps/web S09) read
 * `symptoms` + `symptom_categories`; this is where an operator maintains them. Reads use the
 * service role so inactive symptoms are visible here (public RLS hides them).
 */
export default async function SymptomsPage() {
  await requireRole('admin');
  const supabase = createServiceRoleClient();

  const [symptomsRes, categoriesRes] = await Promise.all([
    supabase
      .from('symptoms')
      .select(
        'id, slug, title_translations, description_translations, cover_image_url, is_emergency, is_active, display_order, common_causes_translations, when_to_see_doctor_translations, updated_at, symptom_categories(category_id, display_order)'
      )
      .is('deleted_at', null)
      .order('display_order', { ascending: true })
      .order('slug', { ascending: true })
      .limit(1000),
    supabase
      .from('categories')
      .select('id, slug, name_translations, is_active')
      .is('deleted_at', null)
      .order('display_order', { ascending: true })
      .limit(500),
  ]);

  const error = symptomsRes.error ?? categoriesRes.error;
  if (error) {
    return (
      <div className="rounded-lg border border-emergency-200 bg-emergency-50 p-6 text-admin-body text-emergency-700">
        লক্ষণ লোড করা যায়নি: {error.message}
      </div>
    );
  }

  type Raw = Omit<SymptomRow, 'category_ids'> & { symptom_categories: { category_id: string; display_order: number }[] | null };
  const symptoms: SymptomRow[] = ((symptomsRes.data ?? []) as unknown as Raw[]).map(({ symptom_categories, ...row }) => ({
    ...row,
    category_ids: [...(symptom_categories ?? [])].sort((a, b) => a.display_order - b.display_order).map((l) => l.category_id),
  }));
  const categories = (categoriesRes.data ?? []) as unknown as CategoryOption[];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-admin-h1 text-neutral-900">লক্ষণ (Symptoms) ম্যানেজমেন্ট</h1>
        <p className="mt-1 text-admin-body text-neutral-500">
          সাইটের “লক্ষণ” তালিকা ও বিস্তারিত পেজের কন্টেন্ট এখান থেকে নিয়ন্ত্রিত হয়। নিষ্ক্রিয় করলে লক্ষণটি সাইট থেকে সরে যায়, কিন্তু মুছে যায় না — আবার চালু করা যায়।
        </p>
      </div>
      <SymptomsManager initialSymptoms={symptoms} categories={categories} />
    </div>
  );
}
