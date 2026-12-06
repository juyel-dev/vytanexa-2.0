'use server';
import 'server-only';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminSession } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { writeAudit } from '@/lib/audit';
import { oauthContext } from '@/lib/oauth-env';
import { OAuthFailure } from '@/lib/oauth-core';
import { completeAuthorization } from '@/lib/oauth-service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Approve or deny a pending authorization. Only a signed-in super_admin may decide; the request id + nonce bind the form. */
export async function decideAuthorization(formData: FormData): Promise<void> {
  const requestId = String(formData.get('request') ?? '');
  const nonce = String(formData.get('nonce') ?? '');
  const approve = formData.get('decision') === 'approve';
  const scopes = formData.getAll('scope').map(String);
  if (!UUID.test(requestId)) redirect('/oauth/consent?failed=1');

  const session = await getAdminSession();
  if (!session || session.role !== 'super_admin') redirect(`/oauth/consent?request=${requestId}`);
  const ctx = oauthContext();
  if (!ctx) redirect('/oauth/consent?failed=1');

  let target: string;
  try {
    const res = await completeAuthorization(ctx, { requestId, nonce, adminId: session.id, approve, scopes });
    if (res.grant) {
      const db = createServiceRoleClient() as unknown as SupabaseClient;
      await writeAudit(db as never, session.id, 'create', 'agent_token', res.grant.agentTokenId, {
        after: { oauth_client: res.grant.clientName, scopes: res.grant.scopes, via: 'oauth' },
      });
    }
    target = res.redirectUrl;
  } catch (e) {
    if (!(e instanceof OAuthFailure)) console.error('[oauth] consent failed:', e instanceof Error ? e.message : e);
    redirect(`/oauth/consent?request=${requestId}&failed=1`);
  }
  redirect(target);
}
