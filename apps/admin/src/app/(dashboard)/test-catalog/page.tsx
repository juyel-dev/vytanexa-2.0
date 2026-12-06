import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireReadData } from '@/lib/admin-read';
import { TestCatalogManager, type TestRow } from '@/components/test-catalog/TestCatalogManager';

export const dynamic = 'force-dynamic';

/**
 * Test Catalog manager (#143). The public lab-test search and the hospital service forms read
 * `test_catalog`; this is where an operator corrects names, curates popular tests and retires
 * entries. Reads use the service role so inactive tests stay visible here.
 */
export default async function TestCatalogPage() {
  await requireRole('admin');
  const supabase = createServiceRoleClient();
  const res = await supabase
    .from('test_catalog')
    .select('id, canonical_key, name_translations, aliases, category, is_active, is_popular, display_order, updated_at')
    .order('display_order', { ascending: true })
    .order('canonical_key', { ascending: true })
    .limit(2000);
  const tests = requireReadData(res.data, res.error) as unknown as TestRow[];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-admin-h1 text-neutral-900">টেস্ট ক্যাটালগ ম্যানেজমেন্ট</h1>
        <p className="mt-1 text-admin-body text-neutral-500">
          ল্যাব টেস্টের নাম, অ্যালিয়াস ও জনপ্রিয়তা এখান থেকে নিয়ন্ত্রিত হয়। নিষ্ক্রিয় করলে টেস্টটি খোঁজ ও হাসপাতালের ফর্মে আর আসে না, কিন্তু মুছে যায় না — হাসপাতালের পরিষেবা-সংযোগ অক্ষত থাকে।
        </p>
      </div>
      <TestCatalogManager initialTests={tests} />
    </div>
  );
}
