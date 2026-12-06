/**
 * Delegated-execution context for approved agent actions.
 *
 * An agent never holds an admin session. When an action is executed (either
 * auto-allowed on behalf of the token owner, or approved by a human admin) the
 * existing admin route handler is invoked INSIDE this AsyncLocalStorage scope.
 * `requireRole` / `requireRoleApi` / `getAdminSession` then resolve to the
 * delegated human session (role checks still apply to it), and `writeAudit`
 * tags the resulting audit row `actor_type='agent'` with the token + action id.
 *
 * The store can only be entered through `runAsAgent`, which is only called by
 * the executor in agent-actions.ts after a grant / approval check.
 */
import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { AdminSession } from '@/lib/supabase/auth-verify';

export type AgentExecution = {
  /** The human whose authority the action runs under (owner or approver). */
  session: AdminSession;
  tokenId: string;
  actionId: string;
};

const storage = new AsyncLocalStorage<AgentExecution>();

export function runAsAgent<T>(ctx: AgentExecution, fn: () => Promise<T>): Promise<T> {
  return storage.run(ctx, fn);
}

export function currentAgentExecution(): AgentExecution | undefined {
  return storage.getStore();
}
