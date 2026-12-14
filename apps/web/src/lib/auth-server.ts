import 'server-only';
import { cookies } from 'next/headers';
import {
  FIREBASE_SESSION_COOKIE,
  verifyFirebaseIdToken,
  type VerifiedFirebaseToken,
} from '@vytanexa/firebase/server';

export type ServerFirebaseUser = VerifiedFirebaseToken & {
  id: string;
};

/**
 * Resolves the signed-in Firebase user from the verified HttpOnly session cookie.
 * Returns null for guests or expired/invalid tokens.
 */
export async function getFirebaseServerUser(): Promise<ServerFirebaseUser | null> {
  const token = cookies().get(FIREBASE_SESSION_COOKIE)?.value;
  if (!token) return null;
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) return null;
  return {
    ...verified,
    id: verified.uid,
  };
}
