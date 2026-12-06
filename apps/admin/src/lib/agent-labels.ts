/**
 * Human-readable names and metadata for the /agent page (pure, unit-tested).
 *
 * Operation ids (`doctors.update`) are stable identifiers for agents; people
 * should read "Edit doctor". Every registered operation needs an explicit
 * title here — agent-labels.test.ts fails if one is missing, so a new
 * operation can never reach the UI with a raw id as its name.
 * Unknown ids still degrade gracefully via humanize().
 */
import type { GrantMode, AgentScope, Tier } from './agent-types.ts';

export const OPERATION_TITLES: Readonly<Record<string, string>> = {
  'doctors.create': 'Create doctor',
  'doctors.update': 'Edit doctor',
  'doctors.delete': 'Delete doctor',
  'doctors.bulk': 'Bulk doctor action (verify, suspend, feature…)',
  'hospitals.create': 'Create hospital',
  'hospitals.update': 'Edit hospital',
  'hospitals.set_verification': 'Change hospital verification',
  'hospitals.delete': 'Delete hospital',
  'test_catalog.create': 'Add lab test to catalog',
  'categories.create': 'Create category',
  'categories.update': 'Edit category',
  'categories.delete': 'Delete category',
  'categories.reorder': 'Reorder categories',
  'locations.create': 'Create location',
  'locations.update': 'Edit location',
  'locations.delete': 'Delete location',
  'locations.import': 'Import locations in bulk',
  'ambulance.create': 'Create ambulance service',
  'ambulance.update': 'Edit ambulance service',
  'ambulance.set_verification': 'Change ambulance verification',
  'ambulance.delete': 'Delete ambulance service',
  'blood_donors.create': 'Add blood donor',
  'blood_donors.update': 'Edit blood donor',
  'blood_donors.set_verification': 'Change blood donor verification',
  'blood_donors.delete': 'Delete blood donor',
  'blood_inventory.update': 'Update blood bank stock',
  'articles.create': 'Create article',
  'articles.update': 'Edit article',
  'articles.delete': 'Delete article',
  'reviews.reply': 'Reply to a review',
  'notifications.update': 'Edit an unsent notification',
  'notifications.retry_push': 'Retry failed push deliveries',
  'qa.answer': 'Post official answer',
  'polls.create': 'Create poll',
  'polls.update': 'Edit poll',
  'polls.close': 'Close poll',
  'polls.delete': 'Delete poll',
  'custom_pages.create': 'Create custom page',
  'custom_pages.update': 'Edit custom page',
  'custom_pages.delete': 'Delete custom page',
  'custom_pages.menu': 'Reorder site menu',
  'notifications.send': 'Send push notification',
  'leads.set_status': 'Change lead status',
  'ads.create': 'Create ad',
  'ads.update': 'Edit ad',
  'ads.delete': 'Delete ad',
  'subscription_plans.update': 'Edit subscription plan',
  'subscriptions.create': 'Create subscription',
  'subscriptions.update': 'Edit subscription',
  'subscriptions.delete': 'Delete subscription',
  'settings.flags': 'Toggle feature switches',
  'settings.general': 'Edit general settings',
  'settings.homepage': 'Edit homepage layout',
  'settings.footer': 'Edit footer & contact details',
  'settings.theme': 'Edit theme & branding',
};

/** Display order and titles for operation groups (the part of the id before the dot). */
export const GROUPS: ReadonlyArray<{ id: string; title: string }> = [
  { id: 'doctors', title: 'Doctors' },
  { id: 'hospitals', title: 'Hospitals' },
  { id: 'ambulance', title: 'Ambulance services' },
  { id: 'blood_donors', title: 'Blood donors' },
  { id: 'blood_inventory', title: 'Blood bank stock' },
  { id: 'test_catalog', title: 'Lab test catalog' },
  { id: 'categories', title: 'Categories' },
  { id: 'locations', title: 'Locations' },
  { id: 'articles', title: 'Articles' },
  { id: 'reviews', title: 'Reviews' },
  { id: 'qa', title: 'Community Q&A' },
  { id: 'polls', title: 'Polls' },
  { id: 'custom_pages', title: 'Custom pages' },
  { id: 'notifications', title: 'Notifications' },
  { id: 'leads', title: 'Leads' },
  { id: 'ads', title: 'Ads' },
  { id: 'subscription_plans', title: 'Subscription plans' },
  { id: 'subscriptions', title: 'Subscriptions' },
  { id: 'settings', title: 'Site settings' },
];

export function hasExplicitTitle(operationId: string): boolean {
  return operationId in OPERATION_TITLES;
}

/** "some_thing.do_it" -> "Do it some thing" (last-resort fallback for unregistered ids). */
export function humanize(operationId: string): string {
  const [entity = '', verb = ''] = operationId.split('.');
  const words = `${verb} ${entity}`.replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : operationId;
}

export function operationTitle(operationId: string): string {
  return OPERATION_TITLES[operationId] ?? humanize(operationId);
}

export function groupId(operationId: string): string {
  return operationId.split('.')[0] ?? operationId;
}

export function groupTitle(id: string): string {
  return GROUPS.find((g) => g.id === id)?.title ?? humanize(`${id}.`).trim();
}

export type OperationGroup<T> = { id: string; title: string; items: T[] };

/** Group operations by entity in display order; unknown groups sort last, alphabetically. */
export function groupOperations<T extends { id: string }>(ops: readonly T[]): OperationGroup<T>[] {
  const byGroup = new Map<string, T[]>();
  for (const op of ops) {
    const g = groupId(op.id);
    byGroup.set(g, [...(byGroup.get(g) ?? []), op]);
  }
  const known = GROUPS.filter((g) => byGroup.has(g.id)).map((g) => g.id);
  const unknown = [...byGroup.keys()].filter((k) => !known.includes(k)).sort();
  return [...known, ...unknown].map((id) => ({ id, title: groupTitle(id), items: byGroup.get(id) ?? [] }));
}

export const TIER_META: Readonly<Record<Tier, { label: string; hint: string }>> = {
  standard: { label: 'Standard', hint: 'Reversible edits and creations.' },
  high: { label: 'High impact', hint: 'Deletes, verification, bulk changes, ads, notifications, personal data.' },
  critical: { label: 'Critical', hint: 'Site-wide settings and money. Only a super admin can approve; never runs automatically.' },
};

export const MODE_META: Readonly<Record<GrantMode, { label: string; hint: string }>> = {
  approve: { label: 'Needs approval', hint: 'Waits for you in the Approvals tab. This is the default.' },
  allow: { label: 'Runs automatically', hint: 'Runs immediately with the token owner’s permissions.' },
  deny: { label: 'Blocked', hint: 'The agent cannot propose this at all.' },
};

export const SCOPE_META: Readonly<Record<AgentScope, { label: string; hint: string }>> = {
  read: { label: 'Read', hint: 'Look at data and the moderation queues. Changes nothing.' },
  moderate: { label: 'Moderate', hint: 'Suggest or record decisions on reviews, questions and reports.' },
  propose: { label: 'Propose', hint: 'Propose changes. Each one still follows its approval rule.' },
};

export const SCOPES: readonly AgentScope[] = ['read', 'moderate', 'propose'];

export type StatusTone = 'success' | 'danger' | 'neutral' | 'info' | 'warning';

export const STATUS_META: Readonly<Record<string, { label: string; tone: StatusTone; hint: string }>> = {
  pending: { label: 'Waiting for approval', tone: 'warning', hint: 'Needs a decision.' },
  executing: { label: 'Running', tone: 'info', hint: 'Approved and currently running.' },
  executed: { label: 'Completed', tone: 'success', hint: 'The change was applied.' },
  failed: { label: 'Failed', tone: 'danger', hint: 'It ran but the change was not applied. See the error details.' },
  declined: { label: 'Declined', tone: 'neutral', hint: 'A person declined it. Nothing changed.' },
  expired: { label: 'Expired', tone: 'neutral', hint: 'Nobody decided in time. Nothing changed.' },
  cancelled: { label: 'Withdrawn', tone: 'neutral', hint: 'The agent took it back, or its access was revoked. Nothing changed.' },
};

export function statusMeta(status: string) {
  return STATUS_META[status] ?? { label: status, tone: 'neutral' as const, hint: '' };
}
