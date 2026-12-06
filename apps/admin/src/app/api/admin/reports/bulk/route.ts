import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';

const schema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(['resolved', 'dismissed']),
});

/** POST /api/admin/reports/bulk — mirrors reviews/bulk exactly. */
export async function POST(request: Request) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  const { session } = guard;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: 'অবৈধ ডেটা' }, { status: 400 });
  const { ids, action } = parsed.data;
  const supabase = createServiceRoleClient();

  const { data: existing } = await supabase
    .from('data_reports')
    .select('id, status, resolved_by, resolved_at')
    .in('id', ids);
  const rows = existing ?? [];
  const found = new Set(rows.map((r) => r.id));
  if (ids.some((id) => !found.has(id))) {
    return NextResponse.json({ error: 'কিছু রিপোর্ট আর বিদ্যমান নেই — রিফ্রেশ করুন' }, { status: 400 });
  }

  const { error } = await supabase
    .from('data_reports')
    .update({ status: action, resolved_by: session.id, resolved_at: new Date().toISOString() } as never)
    .in('id', ids);
  if (error) return NextResponse.json({ error: 'বাল্ক অ্যাকশন করা যায়নি' }, { status: 500 });

  await writeAudit(supabase, session.id, 'update', 'data_report_bulk', null, {
    before: rows.map((r) => ({
      id: r.id,
      status: r.status,
      resolved_by: r.resolved_by,
      resolved_at: r.resolved_at,
    })),
    after: { ids, action },
  });
  return NextResponse.json({ ok: true, updated: ids.length });
}
