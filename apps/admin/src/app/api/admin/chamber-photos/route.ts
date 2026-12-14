import 'server-only';
import { NextResponse } from 'next/server';
import type { Database } from '@vytanexa/database';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import {
  chamberPhotoUrlProblem,
  isSeedPhotoPath,
  isUuid,
  seedPhotoUrl,
} from '@/lib/chamber-photos';

type PhotoRow = Database['public']['Tables']['chamber_photos']['Row'];

function withUrl(row: PhotoRow) {
  if (isSeedPhotoPath(row.storage_path)) return { ...row, url: seedPhotoUrl(row.storage_path) };
  // TODO(storage): Resolve Firebase Storage path when upgraded to Blaze plan.
  return { ...row, url: row.storage_path };
}

/** GET /api/admin/chamber-photos?chamber_id=<uuid> — photos of one chamber. Gate: admin. */
export async function GET(request: Request) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  const chamberId = new URL(request.url).searchParams.get('chamber_id');
  if (!isUuid(chamberId)) return NextResponse.json({ error: 'চেম্বার আইডি সঠিক নয়' }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from('chamber_photos')
    .select('id, chamber_id, kind, storage_path, created_at')
    .eq('chamber_id', chamberId)
    .order('created_at');
  if (error) {
    console.error('chamber_photos read failed', error.message);
    return NextResponse.json({ error: 'ছবি লোড করা যায়নি' }, { status: 500 });
  }
  return NextResponse.json({ photos: (data ?? []).map((r) => withUrl(r)) });
}

/**
 * POST /api/admin/chamber-photos — JSON { chamber_id, kind, image_url }.
 * Spark-plan mode stores external HTTPS image URLs without Cloud Storage uploads.
 * TODO(storage): Restore WebP Storage upload when upgraded to Firebase Blaze plan.
 */
export async function POST(request: Request) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;

  const body = (await request.json().catch(() => null)) as {
    chamber_id?: unknown;
    kind?: unknown;
    image_url?: unknown;
  } | null;
  if (!body) return NextResponse.json({ error: 'অবৈধ অনুরোধ' }, { status: 400 });

  const chamberId = body.chamber_id;
  const kind = body.kind;
  const imageUrl = typeof body.image_url === 'string' ? body.image_url.trim() : '';

  if (!isUuid(chamberId)) return NextResponse.json({ error: 'চেম্বার আইডি সঠিক নয়' }, { status: 400 });
  const problem = chamberPhotoUrlProblem({ kind, imageUrl });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: chamber } = await supabase
    .from('chambers')
    .select('id, doctor_id')
    .eq('id', chamberId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!chamber) return NextResponse.json({ error: 'চেম্বার পাওয়া যায়নি' }, { status: 404 });

  const { data: existing } = await supabase
    .from('chamber_photos')
    .select('id, chamber_id, kind, storage_path, created_at')
    .eq('chamber_id', chamberId)
    .eq('kind', kind as string)
    .maybeSingle();

  const write = existing
    ? await supabase.from('chamber_photos').update({ storage_path: imageUrl }).eq('id', existing.id).select().single()
    : await supabase.from('chamber_photos').insert({ chamber_id: chamberId, kind: kind as string, storage_path: imageUrl }).select().single();

  if (write.error || !write.data) {
    console.error('chamber_photos write failed', write.error?.message);
    return NextResponse.json({ error: 'ছবি সংরক্ষণ করা যায়নি' }, { status: 500 });
  }

  await writeAudit(supabase, guard.session.id, existing ? 'update' : 'create', 'chamber_photo', write.data.id, {
    before: existing ?? undefined,
    after: write.data,
  });
  return NextResponse.json({ photo: withUrl(write.data) }, { status: existing ? 200 : 201 });
}
