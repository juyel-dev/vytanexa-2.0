import type { User } from 'firebase/auth';

type LegacyUserLike = {
  displayName?: string | null;
  photoURL?: string | null;
  user_metadata?: Record<string, unknown>;
};

/** Display name + avatar a sign-in provider (Google) attached to the session. Read-only; never stored by us. */
export function providerProfile(
  user: Pick<User, 'displayName' | 'photoURL'> | LegacyUserLike | null | undefined
): { name: string | null; avatarUrl: string | null } {
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const legacy = (user as LegacyUserLike | null | undefined)?.user_metadata ?? {};
  const avatar = str(user?.photoURL) ?? str(legacy.avatar_url) ?? str(legacy.picture);
  return {
    name: str(user?.displayName) ?? str(legacy.full_name) ?? str(legacy.name),
    // Only https images; anything else is ignored.
    avatarUrl: avatar && /^https:\/\//i.test(avatar) ? avatar : null,
  };
}
