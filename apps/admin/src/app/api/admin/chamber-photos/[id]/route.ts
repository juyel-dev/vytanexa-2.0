import 'server-only';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { requireRoleApi } from '@/lib/supabase/auth-verify';
import { writeAudit } from '@/lib/audit';
import { CHAMBER_PHOTO_BUCKET, isSeedPhotoPath, isUuid } from '@/lib/chamber-photos';

/** DELETE /api/admin/chamber-photos/[id] — remove one photo (row, then file). Gate: admin. Audited. */
export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const guard = await requireRoleApi('admin');
  if ('error' in guard) return guard.error;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'আইডি সঠিক নয়' }, { status: 400 });

  const supabase = createServiceRoleClient();
  const { data: row } = await supabase
    .from('chamber_photos')
    .select('id, chamber_id, kind, storage_path, created_at')
    .eq('id', params.id)
    .maybeSingle();
  if (!row) return NextResponse.json({ error: 'ছবি পাওয়া যায়নি' }, { status: 404 });

  const { error } = await supabase.from('chamber_photos').delete().eq('id', params.id);
  if (error) {
    console.error('chamber_photos delete failed', error.message);
    return NextResponse.json({ error: 'ছবি মুছতে পারা যায়নি' }, { status: 500 });
  }
  // The row is the source of truth; a leftover file is harmless, so a storage failure is only logged.
  if (!isSeedPhotoPath(row.storage_path)) {
    const { error: storageError } = await supabase.storage.from(CHAMBER_PHOTO_BUCKET).remove([row.storage_path]);
    if (storageError) console.error('chamber photo file remove failed', storageError.message);
  }

  await writeAudit(supabase, guard.session.id, 'delete', 'chamber_photo', row.id, { before: row });
  return NextResponse.json({ ok: true });
}
