import type { User } from '@supabase/supabase-js';

/** Display name + avatar a sign-in provider (Google) attached to the session. Read-only; never stored by us. */
export function providerProfile(user: Pick<User, 'user_metadata'> | null | undefined): { name: string | null; avatarUrl: string | null } {
  const m = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const avatar = str(m.avatar_url) ?? str(m.picture);
  return {
    name: str(m.full_name) ?? str(m.name),
    // Only https images; anything else is ignored.
    avatarUrl: avatar && /^https:\/\//i.test(avatar) ? avatar : null,
  };
}
