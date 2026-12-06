import type { SupabaseClient } from '@supabase/supabase-js';
import { requireRole } from '@/lib/supabase/auth-verify';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { AuditLogViewer } from '@/components/audit/AuditLogViewer';
import { redactAudit } from '@/lib/audit-redact';

export const dynamic = 'force-dynamic';

type SP = { q?: string; admin?: string; action?: string; entity?: string; actor?: string; page?: string };

export default async function AuditLogPage({ searchParams }: { searchParams: SP }) {
  await requireRole('admin');
  const supabase = createServiceRoleClient();
  // Untyped: actor_type / agent_* columns are not in the generated types yet.
  const db = supabase as unknown as SupabaseClient;

  const q = (searchParams.q ?? '').trim();
  const adminFilter = (searchParams.admin ?? '').trim();
  const actionFilter = (searchParams.action ?? '').trim();
  const entityFilter = (searchParams.entity ?? '').trim();
  const actorFilter = searchParams.actor === 'agent' || searchParams.actor === 'human' ? searchParams.actor : '';
  const page = Math.max(1, parseInt(searchParams.page ?? '1', 10) || 1);
  const perPage = 25;

  const [{ data: admins }] = await Promise.all([
    supabase.from('admin_users').select('id, name').order('name').limit(100),
  ]);

  let query = db.from('audit_logs').select('id, admin_id, action, entity_type, entity_id, before_data, after_data, ip_address, created_at, actor_type, agent_token_id, agent_action_id, admin_users(name)', { count: 'exact' }).order('created_at', { ascending: false });

  if (adminFilter) query = query.eq('admin_id', adminFilter);
  if (actionFilter) query = query.eq('action', actionFilter);
  if (entityFilter) query = query.eq('entity_type', entityFilter);
  if (actorFilter) query = query.eq('actor_type', actorFilter);
  if (q) {
    const esc = q.replace(/%/g, '\\%');
    query = query.or(`entity_type.ilike.%${esc}%,entity_id.ilike.%${esc}%,action.ilike.%${esc}%`);
  }

  query = query.range((page - 1) * perPage, page * perPage - 1);

  const { data: logs, count, error } = await query;

  if (error) return <div className="rounded-lg border border-emergency-200 bg-emergency-50 p-6 text-admin-body text-emergency-700">অডিট লগ লোড করা যায়নি: {error.message}</div>;

  // Names of the agent tokens that appear on this page.
  const rows = (logs ?? []) as unknown as {
    entity_type: string;
    before_data: unknown;
    after_data: unknown;
    agent_token_id: string | null;
  }[];
  const tokenIds = [...new Set(rows.map((r) => r.agent_token_id).filter((v): v is string => !!v))];
  const tokenNames: Record<string, string> = {};
  if (tokenIds.length > 0) {
    const { data: tokens } = await db
      .from('agent_tokens').select('id, name').in('id', tokenIds);
    for (const t of (tokens ?? []) as { id: string; name: string }[]) tokenNames[t.id] = t.name;
  }

  // Rows written before redaction existed may still hold personal data.
  const safeLogs = rows.map((r) => ({
    ...r,
    before_data: redactAudit(r.before_data, r.entity_type),
    after_data: redactAudit(r.after_data, r.entity_type),
    agent_token_name: r.agent_token_id ? (tokenNames[r.agent_token_id] ?? null) : null,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-admin-h1 text-neutral-900">অডিট লগ</h1>
        <p className="mt-1 text-admin-body text-neutral-500">প্রতিটি অ্যাডমিন পরিবর্তনের before/after — accountability।</p>
      </div>
      <AuditLogViewer logs={safeLogs as never} total={count ?? 0} page={page} perPage={perPage} admins={(admins ?? []) as never} currentFilters={{ q, admin: adminFilter, action: actionFilter, entity: entityFilter, actor: actorFilter }} />
    </div>
  );
}
