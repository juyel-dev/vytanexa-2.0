import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';

type Client = SupabaseClient<Database>;

/** The signed-in user's own doctor profile summary (works while hidden or unverified), or null. */
export async function getMyDoctorHome(supabase: Client) {
  const { data, error } = await supabase.rpc('get_my_doctor_home');
  if (error) throw new Error(`getMyDoctorHome failed: ${error.message}`);
  return data?.[0] ?? null;
}

/** The signed-in user's open claim, if any (RLS limits the table to their own rows). */
export async function getMyOpenClaim(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from('doctor_claims')
    .select('id, doctor_id, created_at')
    .eq('user_id', userId)
    .eq('status', 'pending')
    .maybeSingle();
  if (error) throw new Error(`getMyOpenClaim failed: ${error.message}`);
  if (!data) return null;
  // The doctor row is only readable when the profile is public; a missing name is fine.
  const { data: doctor } = await supabase.from('doctors').select('name_translations').eq('id', data.doctor_id).maybeSingle();
  return { ...data, doctorNames: (doctor?.name_translations ?? null) as Database['public']['Tables']['doctors']['Row']['name_translations'] | null };
}

/** A public doctor by slug, only the fields the claim page shows. */
export async function getDoctorForClaim(supabase: Client, slug: string) {
  const { data } = await supabase.from('doctors').select('id, slug, name_translations').eq('slug', slug).maybeSingle();
  return data;
}
