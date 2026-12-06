import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';
import type { ChamberEditData, DoctorEditData } from '@/lib/doctor-edit';

type Client = SupabaseClient<Database>;

export type MyDoctorProfile = { doctor: DoctorEditData; chambers: ChamberEditData[] };

/** The signed-in owner's full editable profile and chambers, or null when they own none. */
export async function getMyDoctorProfile(supabase: Client): Promise<MyDoctorProfile | null> {
  const { data, error } = await supabase.rpc('get_my_doctor_profile');
  if (error) throw new Error(`getMyDoctorProfile failed: ${error.message}`);
  return (data as MyDoctorProfile | null) ?? null;
}

export async function getSpecialtyOptions(supabase: Client) {
  const { data, error } = await supabase.from('categories').select('id, name_translations').order('display_order', { ascending: true });
  if (error) throw new Error(`getSpecialtyOptions failed: ${error.message}`);
  return data ?? [];
}

/** Places a chamber can sit in (anything below the state level). */
export async function getAreaOptions(supabase: Client) {
  const { data, error } = await supabase
    .from('locations')
    .select('id, name_translations, type')
    .neq('type', 'state')
    .eq('is_active', true)
    .is('deleted_at', null)
    .order('display_order', { ascending: true })
    .limit(2000);
  if (error) throw new Error(`getAreaOptions failed: ${error.message}`);
  return data ?? [];
}

export type PhotoSubmission = { id: string; status: string; storage_path: string; decision_note: string | null; created_at: string };

/** The owner's most recent photo submission (RLS limits the table to their own doctor). */
export async function getLatestPhotoSubmission(supabase: Client): Promise<PhotoSubmission | null> {
  const { data, error } = await supabase
    .from('doctor_photo_submissions')
    .select('id, status, storage_path, decision_note, created_at')
    .neq('status', 'replaced')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`getLatestPhotoSubmission failed: ${error.message}`);
  return data;
}
