/**
 * Shared, serialisable view types for the /agent page.
 * Pure types only (no runtime, no server-only) so server loaders and client
 * components can both import them.
 */
import type { Review } from './agent-review.ts';

export type Tier = 'standard' | 'high' | 'critical';
export type GrantMode = 'allow' | 'approve' | 'deny';
export type AgentScope = 'read' | 'moderate' | 'propose';

export type ActionStatus = 'pending' | 'executing' | 'executed' | 'failed' | 'declined' | 'expired' | 'cancelled';

export type ReviewView = Review;

export type ActionView = {
  id: string;
  operation: string;
  tier: Tier;
  mode: 'approve' | 'allow';
  path: string;
  params: { id?: string };
  body: unknown;
  summary: string | null;
  status: ActionStatus | (string & {});
  created_at: string;
  expires_at: string;
  result_status: number | null;
  result: unknown;
  decision_note: string | null;
  agent_tokens: { name: string } | null;
  review?: ReviewView;
};

export type TokenView = {
  id: string;
  name: string;
  scopes: string[];
  daily_action_cap: number;
  is_active: boolean;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
  /** OAuth client_id when connected via OAuth (self-declared by the client, not a verified identity). */
  client_id: string | null;
  /** Computed on the server (expires_at has passed). */
  expired: boolean;
  grants: Record<string, 'allow' | 'deny'>;
  limits: Record<string, number>;
};

export type OperationView = { id: string; summary: string; tier: Tier };
