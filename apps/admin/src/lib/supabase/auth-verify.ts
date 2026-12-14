import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '@vytanexa/firebase';
import {
  ADMIN_SESSION_COOKIE,
  verifyFirebaseIdToken,
  type VerifiedFirebaseToken,
} from '@vytanexa/firebase/server';
import { currentAgentExecution } from '@/lib/agent-context';

export const APP_ROLES = ['super_admin', 'admin', 'moderator', 'editor'] as const;
export type AppRole = (typeof APP_ROLES)[number];

export type AdminSession = {
  id: string;
  name: string;
  role: AppRole;
  permissions: Record<string, unknown>;
  isActive: true;
};

function isAppRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (APP_ROLES as readonly string[]).includes(value);
}

/**
 * Resolves admin role/permissions from a verified Firebase ID token:
 * 1) Firebase Auth custom claims (`role` or `admin: true`)
 * 2) Firestore `admin_users/{uid}` or `admin_users` matched by verified Google email
 * 3) `ADMIN_BOOTSTRAP_EMAIL` env var match (for initial super_admin setup)
 */
export async function resolveAdminFromToken(
  verified: VerifiedFirebaseToken
): Promise<AdminSession | null> {
  if (!verified.emailVerified) return null;

  // 1. Custom claims (primary Firebase RBAC mechanism)
  if (verified.claims.admin === true || isAppRole(verified.role)) {
    const role: AppRole = isAppRole(verified.role) ? verified.role : 'admin';
    return {
      id: verified.uid,
      name: verified.name ?? verified.email ?? 'Admin',
      role,
      permissions:
        typeof verified.claims.permissions === 'object' && verified.claims.permissions !== null
          ? (verified.claims.permissions as Record<string, unknown>)
          : {},
      isActive: true,
    };
  }

  // 2. Firestore `admin_users/{uid}` or email-invited operator doc
  try {
    const snap = await getDoc(doc(db, 'admin_users', verified.uid));
    if (snap.exists()) {
      const data = snap.data() as {
        name?: string;
        role?: string;
        permissions?: Record<string, unknown>;
        is_active?: boolean;
      };
      if (data.is_active === true && isAppRole(data.role)) {
        return {
          id: verified.uid,
          name: data.name ?? verified.name ?? verified.email ?? 'Admin',
          role: data.role,
          permissions: data.permissions ?? {},
          isActive: true,
        };
      }
      return null;
    }

    if (verified.email) {
      const emailSnap = await getDocs(
        query(
          collection(db, 'admin_users'),
          where('email', '==', verified.email.toLowerCase()),
          limit(1)
        )
      );
      if (!emailSnap.empty) {
        const docSnap = emailSnap.docs[0]!;
        const data = docSnap.data() as {
          name?: string;
          role?: string;
          permissions?: Record<string, unknown>;
          is_active?: boolean;
        };
        if (data.is_active === true && isAppRole(data.role)) {
          return {
            id: docSnap.id,
            name: data.name ?? verified.name ?? verified.email ?? 'Admin',
            role: data.role,
            permissions: data.permissions ?? {},
            isActive: true,
          };
        }
        return null;
      }
    }
  } catch {
    // Firestore rule or uninitialized doc — fall through to bootstrap check.
  }

  // 3. Optional bootstrap super_admin email via env var (never hardcoded)
  const bootstrapEmail = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  if (bootstrapEmail && verified.email?.toLowerCase() === bootstrapEmail) {
    return {
      id: verified.uid,
      name: verified.name ?? verified.email ?? 'Super Admin',
      role: 'super_admin',
      permissions: { all_access: true },
      isActive: true,
    };
  }

  return null;
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const delegated = currentAgentExecution();
  if (delegated) return delegated.session;

  const token = cookies().get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;

  const verified = await verifyFirebaseIdToken(token);
  if (!verified) return null;

  return resolveAdminFromToken(verified);
}

export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    redirect('/login');
  }
  return session;
}

const ROLE_RANK: Record<AppRole, number> = {
  editor: 0,
  moderator: 1,
  admin: 2,
  super_admin: 3,
};

export async function requireRole(required: AppRole): Promise<AdminSession> {
  const session = await requireAdmin();
  if (session.role === 'super_admin') return session;

  const hasRole = ROLE_RANK[session.role] >= ROLE_RANK[required];
  const hasOverride =
    session.permissions?.[`${required}_access`] === true ||
    session.permissions?.all_access === true;

  if (!hasRole && !hasOverride) {
    redirect('/login?error=access_denied');
  }
  return session;
}

export async function requireRoleApi(
  required: AppRole
): Promise<{ session: AdminSession } | { error: Response }> {
  const delegated = currentAgentExecution();
  if (delegated) {
    const s = delegated.session;
    const ok =
      s.role === 'super_admin' ||
      ROLE_RANK[s.role] >= ROLE_RANK[required] ||
      s.permissions?.[`${required}_access`] === true ||
      s.permissions?.all_access === true;
    return ok
      ? { session: s }
      : { error: Response.json({ error: 'এই কাজের অনুমতি নেই' }, { status: 403 }) };
  }

  const session = await getAdminSession();
  if (!session) {
    return { error: Response.json({ error: 'লগইন প্রয়োজন' }, { status: 401 }) };
  }

  if (session.role === 'super_admin') return { session };

  const hasRole = ROLE_RANK[session.role] >= ROLE_RANK[required];
  const hasOverride =
    session.permissions?.[`${required}_access`] === true ||
    session.permissions?.all_access === true;
  if (!hasRole && !hasOverride) {
    return { error: Response.json({ error: 'এই কাজের অনুমতি নেই' }, { status: 403 }) };
  }
  return { session };
}