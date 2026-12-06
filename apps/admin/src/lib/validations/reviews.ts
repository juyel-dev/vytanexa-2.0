import { z } from 'zod';

/**
 * Body of PATCH /api/admin/reviews/[id]. Lives here (not in the route file) because the agent
 * operation registry needs the same schema, and a Next.js route module may only export HTTP
 * handlers and config; any other export fails `next build`.
 */
export const reviewPatchSchema = z.object({
  status: z.enum(['approved', 'rejected']).optional(),
  reason: z.string().trim().max(500).optional(),
  admin_reply: z.string().trim().max(1000).nullable().optional(),
});

/**
 * Precondition for an AGENT setting a public reply (`reviews.reply`). The admin UI only offers a reply on
 * approved reviews, but the route itself never enforced it, and a stored reply goes public the moment the
 * review is approved. null = allowed; otherwise the Bengali message for the 409. Clearing a reply is always
 * allowed. Humans are not subject to this rule (the route only calls it inside an agent execution).
 */
export function agentReplyRefusal(
  review: { status: string; deleted_at?: string | null },
  adminReply: string | null | undefined
): string | null {
  if (!adminReply || !adminReply.trim()) return null;
  if (review.deleted_at || review.status !== 'approved') {
    return 'শুধু অনুমোদিত রিভিউতে জবাব দেওয়া যায় — আগে রিভিউটি অনুমোদন করুন';
  }
  return null;
}
