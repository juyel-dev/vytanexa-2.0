import 'server-only';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { Database } from '@vytanexa/database';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import {
  buildChamberPhotoPath,
  CHAMBER_PHOTO_BUCKET,
  chamberPhotoProblem,
  isSeedPhotoPath,
  isUuid,
  seedPhotoUrl,
} from '@/lib/chamber-photos';

type PhotoRow = Database['public']['Tables']['chamber_photos']['Row'];

function withUrl(supabase: ReturnType<typeof createServiceRoleClient>, row: PhotoRow) {
  if (isSeedPhotoPath(row.storage_path)) return { ...row, url: seedPhotoUrl(row.storage_path) };
  const { data } = supabase.storage.from(CHAMBER_PHOTO_BUCKET).getPublicUrl(row.storage_path);
  return { ...row, url: data.publicUrl };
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
  return NextResponse.json({ photos: (data ?? []).map((r) => withUrl(supabase, r)) });
}

/**
 * POST /api/admin/chamber-photos — multipart: chamber_id, kind, file (WebP, ≤ 300 KB). A chamber holds
 * one photo per kind: uploading the same kind again replaces it. Gate: admin. Audited.
 */
export async function POST(request: Request) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'অবৈধ অনুরোধ' }, { status: 400 });
  const chamberId = form.get('chamber_id');
  const kind = form.get('kind');
  const file = form.get('file');
  if (!isUuid(chamberId)) return NextResponse.json({ error: 'চেম্বার আইডি সঠিক নয়' }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: 'ছবি পাওয়া যায়নি' }, { status: 400 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = chamberPhotoProblem({ kind, size: bytes.length, head: bytes.subarray(0, 12) });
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

  const path = buildChamberPhotoPath(chamber.doctor_id, chamber.id, randomUUID());
  const { error: uploadError } = await supabase.storage
    .from(CHAMBER_PHOTO_BUCKET)
    .upload(path, bytes, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
  if (uploadError) {
    console.error('chamber photo upload failed', uploadError.message);
    return NextResponse.json({ error: 'ছবি আপলোড করা যায়নি' }, { status: 500 });
  }

  const write = existing
    ? await supabase.from('chamber_photos').update({ storage_path: path }).eq('id', existing.id).select().single()
    : await supabase.from('chamber_photos').insert({ chamber_id: chamberId, kind: kind as string, storage_path: path }).select().single();

  if (write.error || !write.data) {
    await supabase.storage.from(CHAMBER_PHOTO_BUCKET).remove([path]);
    if (write.error?.code === '23505') {
      return NextResponse.json({ error: 'এই ধরনের ছবি এইমাত্র যোগ হয়েছে, আবার চেষ্টা করুন' }, { status: 409 });
    }
    console.error('chamber_photos write failed', write.error?.message);
    return NextResponse.json({ error: 'ছবি সংরক্ষণ করা যায়নি' }, { status: 500 });
  }

  if (existing && !isSeedPhotoPath(existing.storage_path)) {
    await supabase.storage.from(CHAMBER_PHOTO_BUCKET).remove([existing.storage_path]);
  }

  await writeAudit(supabase, guard.session.id, existing ? 'update' : 'create', 'chamber_photo', write.data.id, {
    before: existing ?? undefined,
    after: write.data,
  });
  return NextResponse.json({ photo: withUrl(supabase, write.data) }, { status: existing ? 200 : 201 });
}
