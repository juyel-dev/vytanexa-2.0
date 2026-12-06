import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { testCreateSchema } from '@/lib/validations/test-catalog';

/**
 * POST /api/admin/test-catalog — add a test to the catalog (Test Catalog manager and the inline
 * hospital-form shortcut share this one path). Gate: admin. Every create is audited (#143).
 */
export async function POST(request: Request) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  const parsed = testCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'অবৈধ ডেটা' }, { status: 400 });
  const body = parsed.data;
  const supabase = createServiceRoleClient();

  const { data: clash } = await supabase.from('test_catalog').select('id').eq('canonical_key', body.canonical_key).maybeSingle();
  if (clash) return NextResponse.json({ error: `canonical_key "${body.canonical_key}" আগে থেকেই আছে` }, { status: 409 });

  const { data: created, error } = await supabase
    .from('test_catalog')
    .insert({
      canonical_key: body.canonical_key,
      name_translations: body.name_translations,
      aliases: body.aliases,
      category: body.category || null,
      is_popular: body.is_popular,
      display_order: body.display_order,
      is_active: true,
    } as never)
    .select()
    .single();

  if (error?.code === '23505') {
    return NextResponse.json({ error: `canonical_key "${body.canonical_key}" আগে থেকেই আছে` }, { status: 409 });
  }
  if (error || !created) {
    console.error('test_catalog insert failed', error?.message);
    return NextResponse.json({ error: 'ক্যাটালগে যোগ করা যায়নি' }, { status: 500 });
  }

  await writeAudit(supabase, guard.session.id, 'create', 'test_catalog', created.id, { after: created });
  return NextResponse.json({ test: created }, { status: 201 });
}
