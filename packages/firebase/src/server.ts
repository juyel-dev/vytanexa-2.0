import crypto from 'node:crypto';
import { firebaseConfig } from './config';

export const FIREBASE_SESSION_COOKIE = 'vytanexa_fb_session';
export const ADMIN_SESSION_COOKIE = 'vytanexa_admin_session';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }

  const response = await fetch(GOOGLE_CERTS_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Failed to fetch Firebase public keys: ${response.status}`);
  }
  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') ?? '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch?.[1] ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = {
    certs,
    expiresAt: now + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (padded.length % 4)) % 4;
    const json = Buffer.from(padded + '='.repeat(padLength), 'base64').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
  role?: string;
  admin?: boolean;
  claims: Record<string, unknown>;
}

/**
 * Cryptographically verifies a Firebase ID token (RS256) against Google's
 * public X.509 certificates without requiring `firebase-admin` IAM permissions.
 */
export async function verifyFirebaseIdToken(
  token: string | null | undefined
): Promise<VerifiedFirebaseToken | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerSeg, payloadSeg, sigSeg] = parts;
  if (!headerSeg || !payloadSeg || !sigSeg) return null;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadSeg);
  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const projectId = firebaseConfig.projectId;
  if (!projectId) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0;
  const sub = typeof payload.sub === 'string' ? payload.sub : '';
  const aud = payload.aud;
  const iss = payload.iss;

  if (
    !sub ||
    sub.length > 128 ||
    aud !== projectId ||
    iss !== `https://securetoken.google.com/${projectId}` ||
    exp <= nowSec ||
    iat > nowSec + 300 ||
    authTime > nowSec + 300
  ) {
    return null;
  }

  try {
    let certs = await getGooglePublicCerts(false);
    let pem = certs[header.kid];
    if (!pem) {
      certs = await getGooglePublicCerts(true);
      pem = certs[header.kid];
    }
    if (!pem) return null;

    const paddedSig = sigSeg.replace(/-/g, '+').replace(/_/g, '/');
    const sigPad = (4 - (paddedSig.length % 4)) % 4;
    const signature = Buffer.from(paddedSig + '='.repeat(sigPad), 'base64');

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerSeg}.${payloadSeg}`);
    verifier.end();
    if (!verifier.verify(pem, signature)) {
      return null;
    }

    const picture = typeof payload.picture === 'string' && /^https:\/\//i.test(payload.picture)
      ? payload.picture
      : null;

    return {
      uid: sub,
      email: typeof payload.email === 'string' ? payload.email : null,
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === 'string' ? payload.name : null,
      picture,
      role: typeof payload.role === 'string' ? payload.role : undefined,
      admin: payload.admin === true,
      claims: payload,
    };
  } catch (error) {
    console.error('verifyFirebaseIdToken failed:', error instanceof Error ? error.message : String(error));
    return null;
  }
}
