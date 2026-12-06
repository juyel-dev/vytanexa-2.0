/**
 * Agent operation registry — the ONLY admin actions an MCP agent can propose.
 *
 * Every entry maps a stable operation id to an existing, already-validated and
 * already-audited `/api/admin/*` route handler. Nothing is re-implemented: an
 * approved action runs the very same handler a human's click would, under the
 * approving (or delegating) admin's session (see agent-context.ts).
 *
 * Tiers (what a mistake costs):
 *   standard  reversible data edits/creates (content, catalog, lead status)
 *   high      deletes, verification, bulk changes, anything user-visible at
 *             scale or touching personal data (donors), broadcasts, ads
 *   critical  god-mode / site-wide settings and money (plans, subscriptions).
 *             Must be approved by a super_admin and can NEVER be auto-allowed.
 *
 * Deliberately NOT registered (an agent cannot do what it has no operation for):
 *   admin accounts & roles, login/sign-out, agent tokens & grants themselves,
 *   and a verification_status smuggled through a create/edit (each entity has a
 *   dedicated, higher-tier verification operation),
 *   and review/question/report MODERATION (those have their own audited
 *   `/api/agent/decide` flow with dry-run). The one exception on reviews is the public
 *   reply text (`reviews.reply`, admin_reply only; status/reason are forbidden).
 */
import 'server-only';
import { z } from 'zod';
import { effectiveMode, resolvePath } from '@/lib/agent-policy';
import type { AppRole } from '@/lib/supabase/auth-verify';
import { adCreateSchema, adUpdateSchema, planUpdateSchema, subscriptionCreateSchema, subscriptionUpdateSchema } from '@/lib/validations/subscriptions';
import { ambulanceCreateSchema, ambulanceUpdateSchema } from '@/lib/validations/ambulance';
import { answerCreateSchema, articleCreateSchema, articleUpdateSchema } from '@/lib/validations/articles';
import { donorPatchSchema, donorSchema, inventorySchema } from '@/lib/validations/blood';
import { reviewPatchSchema } from '@/lib/validations/reviews';
import { testCreateSchema } from '@/lib/validations/test-catalog';
import { footerSettingsSchema, generalSettingsSchema, themeSettingsSchema } from '@/lib/validations/app-settings';
import { categoryCreateSchema, categoryUpdateSchema } from '@/lib/validations/categories';
import { customPageCreateSchema, customPageUpdateSchema } from '@/lib/validations/custom-pages';
import { doctorCreateSchema, doctorUpdateSchema } from '@/lib/validations/doctors';
import { hospitalCreateSchema, hospitalUpdateSchema } from '@/lib/validations/hospitals';
import { locationCreateSchema, locationImportSchema, locationUpdateSchema } from '@/lib/validations/locations';
import { notificationCreateSchema, notificationUpdateSchema, pollCreateSchema, pollUpdateSchema } from '@/lib/validations/polls';

export type OperationTier = 'standard' | 'high' | 'critical';
export type GrantMode = 'allow' | 'approve' | 'deny';
export type HttpMethod = 'POST' | 'PATCH' | 'DELETE';

type RouteModule = Record<string, unknown>;

export type Operation = {
  id: string;
  summary: string;
  method: HttpMethod;
  /** Route relative to /api/admin, `:id` is the single path parameter. */
  route: string;
  tier: OperationTier;
  /** Lowest human role allowed to approve it. */
  minApproverRole: AppRole;
  requiresId: boolean;
  schema?: z.ZodTypeAny;
  bodyHint?: string;
  /** Body keys the agent may not send through this operation. */
  forbiddenKeys?: string[];
  /** If set, the body may contain ONLY these keys. */
  onlyKeys?: string[];
  /** Derived from the schema: unknown body keys are rejected, not silently dropped. */
  allowedKeys?: string[];
  load: () => Promise<RouteModule>;
};

type OpInput = Omit<Operation, 'minApproverRole' | 'requiresId' | 'allowedKeys'>;

function op(input: OpInput): Operation {
  return {
    ...input,
    requiresId: input.route.includes(':id'),
    allowedKeys: describeFields(input.schema)?.map((f) => f.name),
    minApproverRole: input.tier === 'critical' ? 'super_admin' : 'admin',
  };
}

const bulkDoctorSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(['verify', 'suspend', 'reject', 'feature', 'unfeature']),
});

const idsOrderSchema = z.object({ orderedIds: z.array(z.string().uuid()).min(1).max(200) });
const leadStatusSchema = z.object({ status: z.enum(['new', 'contacted', 'completed', 'cancelled', 'spam']) });
const verificationOnlySchema = z.object({ verification_status: z.enum(['pending', 'verified', 'rejected', 'suspended']) });

export const OPERATIONS: Operation[] = [
  // ───────── doctors ─────────
  op({ id: 'doctors.create', summary: 'Create a doctor (with chambers). Starts unverified; verification is a separate operation (doctors.bulk).', method: 'POST', route: '/doctors', tier: 'standard', forbiddenKeys: ['verification_status'], schema: doctorCreateSchema, load: () => import('@/app/api/admin/doctors/route') }),
  op({ id: 'doctors.update', summary: 'Edit a doctor profile/chambers. Cannot change verification_status (use doctors.bulk).', method: 'PATCH', route: '/doctors/:id', tier: 'standard', schema: doctorUpdateSchema, forbiddenKeys: ['verification_status'], load: () => import('@/app/api/admin/doctors/[id]/route') }),
  op({ id: 'doctors.delete', summary: 'Soft-delete a doctor.', method: 'DELETE', route: '/doctors/:id', tier: 'high', load: () => import('@/app/api/admin/doctors/[id]/route') }),
  op({ id: 'doctors.bulk', summary: 'Bulk verify/suspend/reject/feature/unfeature doctors. Verify needs a registration number on file, max 25 per call.', method: 'POST', route: '/doctors/bulk', tier: 'high', schema: bulkDoctorSchema, load: () => import('@/app/api/admin/doctors/bulk/route') }),

  // ───────── hospitals ─────────
  op({ id: 'hospitals.create', summary: 'Create a hospital (starts unverified; see hospitals.set_verification).', method: 'POST', route: '/hospitals', tier: 'standard', forbiddenKeys: ['verification_status'], schema: hospitalCreateSchema, load: () => import('@/app/api/admin/hospitals/route') }),
  op({ id: 'hospitals.update', summary: 'Edit a hospital. Cannot change verification_status (use hospitals.set_verification).', method: 'PATCH', route: '/hospitals/:id', tier: 'standard', schema: hospitalUpdateSchema, forbiddenKeys: ['verification_status'], load: () => import('@/app/api/admin/hospitals/[id]/route') }),
  op({ id: 'hospitals.set_verification', summary: 'Change a hospital verification_status only.', method: 'PATCH', route: '/hospitals/:id', tier: 'high', schema: verificationOnlySchema, onlyKeys: ['verification_status'], load: () => import('@/app/api/admin/hospitals/[id]/route') }),
  op({ id: 'hospitals.delete', summary: 'Soft-delete a hospital.', method: 'DELETE', route: '/hospitals/:id', tier: 'high', load: () => import('@/app/api/admin/hospitals/[id]/route') }),

  // ───────── catalog ─────────
  op({ id: 'test_catalog.create', summary: 'Add a lab test to the catalog: { canonical_key (a-z, 0-9, _; permanent), name_translations: { bn (required), en, hi }, aliases?: string[] (max 20), category?, is_popular?, display_order? }. Starts active. Read entity test_catalog first: an existing canonical_key is refused with 409. Cannot edit or retire tests.', method: 'POST', route: '/test-catalog', tier: 'standard', schema: testCreateSchema, load: () => import('@/app/api/admin/test-catalog/route') }),
  op({ id: 'categories.create', summary: 'Create a category.', method: 'POST', route: '/categories', tier: 'standard', schema: categoryCreateSchema, load: () => import('@/app/api/admin/categories/route') }),
  op({ id: 'categories.update', summary: 'Edit a category.', method: 'PATCH', route: '/categories/:id', tier: 'standard', schema: categoryUpdateSchema, load: () => import('@/app/api/admin/categories/[id]/route') }),
  op({ id: 'categories.delete', summary: 'Soft-delete a category.', method: 'DELETE', route: '/categories/:id', tier: 'high', load: () => import('@/app/api/admin/categories/[id]/route') }),
  op({ id: 'categories.reorder', summary: 'Set category display order from an ordered id list.', method: 'POST', route: '/categories/reorder', tier: 'standard', schema: idsOrderSchema, load: () => import('@/app/api/admin/categories/reorder/route') }),
  op({ id: 'locations.create', summary: 'Create a location.', method: 'POST', route: '/locations', tier: 'standard', schema: locationCreateSchema, load: () => import('@/app/api/admin/locations/route') }),
  op({ id: 'locations.update', summary: 'Edit a location.', method: 'PATCH', route: '/locations/:id', tier: 'standard', schema: locationUpdateSchema, load: () => import('@/app/api/admin/locations/[id]/route') }),
  op({ id: 'locations.delete', summary: 'Soft-delete a location.', method: 'DELETE', route: '/locations/:id', tier: 'high', load: () => import('@/app/api/admin/locations/[id]/route') }),
  op({ id: 'locations.import', summary: 'Bulk import locations.', method: 'POST', route: '/locations/import', tier: 'high', schema: locationImportSchema, load: () => import('@/app/api/admin/locations/import/route') }),
  op({ id: 'ambulance.create', summary: 'Create an ambulance service.', method: 'POST', route: '/ambulance', tier: 'standard', forbiddenKeys: ['verification_status'], schema: ambulanceCreateSchema, load: () => import('@/app/api/admin/ambulance/route') }),
  op({ id: 'ambulance.update', summary: 'Edit an ambulance service.', method: 'PATCH', route: '/ambulance/:id', tier: 'standard', forbiddenKeys: ['verification_status'], schema: ambulanceUpdateSchema, load: () => import('@/app/api/admin/ambulance/[id]/route') }),
  op({ id: 'ambulance.set_verification', summary: 'Change an ambulance service verification_status only.', method: 'PATCH', route: '/ambulance/:id', tier: 'high', schema: verificationOnlySchema, onlyKeys: ['verification_status'], load: () => import('@/app/api/admin/ambulance/[id]/route') }),
  op({ id: 'ambulance.delete', summary: 'Soft-delete an ambulance service.', method: 'DELETE', route: '/ambulance/:id', tier: 'high', load: () => import('@/app/api/admin/ambulance/[id]/route') }),

  // ───────── blood service (personal data → high) ─────────
  op({ id: 'blood_donors.create', summary: 'Create a blood donor record.', method: 'POST', route: '/blood-donors', tier: 'high', forbiddenKeys: ['verification_status'], schema: donorSchema, load: () => import('@/app/api/admin/blood-donors/route') }),
  op({ id: 'blood_donors.update', summary: 'Edit/moderate a blood donor record.', method: 'PATCH', route: '/blood-donors/:id', tier: 'high', schema: donorPatchSchema, forbiddenKeys: ['verification_status'], load: () => import('@/app/api/admin/blood-donors/[id]/route') }),
  op({ id: 'blood_donors.set_verification', summary: 'Change a blood donor verification_status only.', method: 'PATCH', route: '/blood-donors/:id', tier: 'high', schema: verificationOnlySchema, onlyKeys: ['verification_status'], load: () => import('@/app/api/admin/blood-donors/[id]/route') }),
  op({ id: 'blood_donors.delete', summary: 'Soft-delete a blood donor record.', method: 'DELETE', route: '/blood-donors/:id', tier: 'high', load: () => import('@/app/api/admin/blood-donors/[id]/route') }),

  op({ id: 'blood_inventory.update', summary: 'Set blood-bank stock for ONE hospital: { hospital_id, inventory: [{ blood_group, stock_level }] }, 1-8 distinct groups, stock_level available|low|unavailable|unknown. One atomic upsert; every call stamps reported_at = now, and the public site hides stock older than 48h, so only send levels you verified recently. Read current stock first with query_data entity blood_bank_inventory.', method: 'POST', route: '/blood-inventory', tier: 'high', schema: inventorySchema, load: () => import('@/app/api/admin/blood-inventory/route') }),

  // ───────── content ─────────
  op({ id: 'articles.create', summary: 'Create an article (draft or published).', method: 'POST', route: '/articles', tier: 'standard', schema: articleCreateSchema, load: () => import('@/app/api/admin/articles/route') }),
  op({ id: 'articles.update', summary: 'Edit an article.', method: 'PATCH', route: '/articles/:id', tier: 'standard', schema: articleUpdateSchema, load: () => import('@/app/api/admin/articles/[id]/route') }),
  op({ id: 'articles.delete', summary: 'Soft-delete an article.', method: 'DELETE', route: '/articles/:id', tier: 'high', load: () => import('@/app/api/admin/articles/[id]/route') }),
  op({ id: 'reviews.reply', summary: 'Set or clear the PUBLIC reply under an already APPROVED review (body: only admin_reply, max 1000 chars; empty or null clears it). status and reason are not accepted: approve or reject reviews through /api/agent/decide, then reply. A reply to a pending, rejected or deleted review is refused.', method: 'PATCH', route: '/reviews/:id', tier: 'high', schema: reviewPatchSchema, onlyKeys: ['admin_reply'], forbiddenKeys: ['status', 'reason'], load: () => import('@/app/api/admin/reviews/[id]/route') }),
  op({ id: 'qa.answer', summary: 'Post an official answer to a community question.', method: 'POST', route: '/qa/answer', tier: 'standard', schema: answerCreateSchema, load: () => import('@/app/api/admin/qa/answer/route') }),
  op({ id: 'polls.create', summary: 'Create a poll.', method: 'POST', route: '/polls', tier: 'standard', schema: pollCreateSchema, load: () => import('@/app/api/admin/polls/route') }),
  op({ id: 'polls.update', summary: 'Edit a poll.', method: 'PATCH', route: '/polls/:id', tier: 'standard', schema: pollUpdateSchema, load: () => import('@/app/api/admin/polls/[id]/route') }),
  op({ id: 'polls.close', summary: 'Close a poll now.', method: 'POST', route: '/polls/:id/close', tier: 'standard', load: () => import('@/app/api/admin/polls/[id]/close/route') }),
  op({ id: 'polls.delete', summary: 'Soft-delete a poll.', method: 'DELETE', route: '/polls/:id', tier: 'high', load: () => import('@/app/api/admin/polls/[id]/route') }),
  op({ id: 'custom_pages.create', summary: 'Create a custom page.', method: 'POST', route: '/custom-pages', tier: 'standard', schema: customPageCreateSchema, load: () => import('@/app/api/admin/custom-pages/route') }),
  op({ id: 'custom_pages.update', summary: 'Edit a custom page.', method: 'PATCH', route: '/custom-pages/:id', tier: 'standard', schema: customPageUpdateSchema, load: () => import('@/app/api/admin/custom-pages/[id]/route') }),
  op({ id: 'custom_pages.delete', summary: 'Soft-delete a custom page.', method: 'DELETE', route: '/custom-pages/:id', tier: 'high', load: () => import('@/app/api/admin/custom-pages/[id]/route') }),
  op({ id: 'notifications.send', summary: 'Create a notification / banner / push broadcast to users. Not undoable once pushed.', method: 'POST', route: '/notifications', tier: 'high', schema: notificationCreateSchema, load: () => import('@/app/api/admin/notifications/route') }),
  op({ id: 'notifications.update', summary: 'Edit a broadcast that has NOT been pushed yet (title, body, target_url, show_as_banner, is_active, expires_at, publish_at). Not accepted: action (publish_now/expire_now), personal notifications, or a notification that was already pushed. To send one now use notifications.send.', method: 'PATCH', route: '/notifications/:id', tier: 'high', schema: notificationUpdateSchema, forbiddenKeys: ['action'], load: () => import('@/app/api/admin/notifications/[id]/route') }),
  op({ id: 'notifications.retry_push', summary: 'Re-send a live broadcast push only to devices that failed or were skipped (max 3 attempts per device, 5 minute cooldown, enforced by the route). No body.', method: 'POST', route: '/notifications/:id/retry', tier: 'high', load: () => import('@/app/api/admin/notifications/[id]/retry/route') }),

  // ───────── business ─────────
  op({ id: 'leads.set_status', summary: 'Set a patient lead status.', method: 'PATCH', route: '/leads/:id', tier: 'standard', schema: leadStatusSchema, load: () => import('@/app/api/admin/leads/[id]/route') }),
  op({ id: 'ads.create', summary: 'Create an ad placement.', method: 'POST', route: '/ads', tier: 'high', schema: adCreateSchema, load: () => import('@/app/api/admin/ads/route') }),
  op({ id: 'ads.update', summary: 'Edit an ad placement.', method: 'PATCH', route: '/ads/:id', tier: 'high', schema: adUpdateSchema, load: () => import('@/app/api/admin/ads/[id]/route') }),
  op({ id: 'ads.delete', summary: 'Soft-delete an ad placement.', method: 'DELETE', route: '/ads/:id', tier: 'high', load: () => import('@/app/api/admin/ads/[id]/route') }),

  // ───────── critical: money ─────────
  op({ id: 'subscription_plans.update', summary: 'Edit a subscription plan (prices/benefits).', method: 'PATCH', route: '/subscription-plans/:id', tier: 'critical', schema: planUpdateSchema, load: () => import('@/app/api/admin/subscription-plans/[id]/route') }),
  op({ id: 'subscriptions.create', summary: 'Create a subscription for a doctor/hospital.', method: 'POST', route: '/subscriptions', tier: 'critical', schema: subscriptionCreateSchema, load: () => import('@/app/api/admin/subscriptions/route') }),
  op({ id: 'subscriptions.update', summary: 'Edit a subscription.', method: 'PATCH', route: '/subscriptions/:id', tier: 'critical', schema: subscriptionUpdateSchema, load: () => import('@/app/api/admin/subscriptions/[id]/route') }),
  op({ id: 'subscriptions.delete', summary: 'Delete a subscription.', method: 'DELETE', route: '/subscriptions/:id', tier: 'critical', load: () => import('@/app/api/admin/subscriptions/[id]/route') }),

  // ───────── critical: god-mode / site-wide ─────────
  op({ id: 'settings.flags', summary: 'Toggle feature flags (merged into app_settings.features).', method: 'POST', route: '/app-settings/flags', tier: 'critical', schema: z.object({ features: z.record(z.boolean()) }), load: () => import('@/app/api/admin/app-settings/flags/route') }),
  op({ id: 'settings.general', summary: 'Change app name, locales, SEO defaults.', method: 'POST', route: '/app-settings/general', tier: 'critical', schema: generalSettingsSchema, load: () => import('@/app/api/admin/app-settings/general/route') }),
  op({ id: 'settings.homepage', summary: 'Reorder/show/hide homepage sections.', method: 'POST', route: '/app-settings/homepage', tier: 'critical', schema: z.object({ sections: z.array(z.object({ id: z.string().min(1), visible: z.boolean(), order: z.number().int() })).min(1).max(30) }), load: () => import('@/app/api/admin/app-settings/homepage/route') }),
  op({ id: 'settings.footer', summary: 'Change footer links, social links, contact details.', method: 'POST', route: '/app-settings/footer', tier: 'critical', schema: footerSettingsSchema, load: () => import('@/app/api/admin/app-settings/footer/route') }),
  op({ id: 'settings.theme', summary: 'Change logo / favicon / theme.', method: 'POST', route: '/app-settings/theme', tier: 'critical', schema: themeSettingsSchema, load: () => import('@/app/api/admin/app-settings/theme/route') }),
  op({ id: 'custom_pages.menu', summary: 'Reorder / show-hide custom pages in the site menu.', method: 'POST', route: '/custom-pages/menu', tier: 'critical', schema: z.object({ orderedIds: z.array(z.string().uuid()).max(200), visibility: z.record(z.boolean()).optional() }), load: () => import('@/app/api/admin/custom-pages/menu/route') }),
];

const BY_ID = new Map(OPERATIONS.map((o) => [o.id, o]));

export function getOperation(id: string): Operation | undefined {
  return BY_ID.get(id);
}

export { effectiveMode, resolvePath };

type FieldInfo = { name: string; type: string; required: boolean };

function unwrap(schema: z.ZodTypeAny): z.ZodTypeAny {
  let cur: z.ZodTypeAny = schema;
  for (let i = 0; i < 6; i++) {
    const t = (cur._def as { typeName?: string }).typeName;
    if (t === 'ZodEffects') cur = (cur._def as unknown as { schema: z.ZodTypeAny }).schema;
    else if (t === 'ZodOptional' || t === 'ZodNullable' || t === 'ZodDefault') {
      cur = (cur._def as unknown as { innerType: z.ZodTypeAny }).innerType;
    } else break;
  }
  return cur;
}

/** Field names/types of the body schema, so an agent can build a valid body. */
export function describeFields(schema: z.ZodTypeAny | undefined): FieldInfo[] | undefined {
  if (!schema) return undefined;
  const obj = unwrap(schema);
  if ((obj._def as { typeName?: string }).typeName !== 'ZodObject') return undefined;
  const shape = (obj as z.ZodObject<z.ZodRawShape>).shape;
  return Object.entries(shape).map(([name, field]) => {
    const inner = unwrap(field as z.ZodTypeAny);
    return {
      name,
      type: String((inner._def as { typeName?: string }).typeName ?? 'unknown').replace(/^Zod/, '').toLowerCase(),
      required: !(field as z.ZodTypeAny).isOptional(),
    };
  });
}
