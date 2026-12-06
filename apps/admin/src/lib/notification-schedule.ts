/**
 * Announcement lifecycle (pure, no I/O).
 *
 *   draft      saved, never shown
 *   scheduled  will appear at publish_at
 *   live       visible now
 *   expired    past expires_at
 *   inactive   switched off by an admin
 */
export type DeliveryState = 'draft' | 'scheduled' | 'live' | 'expired' | 'inactive';

export type LifecycleFields = {
  is_active: boolean;
  is_draft: boolean;
  publish_at: string | null;
  expires_at: string | null;
};

export function deliveryState(n: LifecycleFields, now: Date = new Date()): DeliveryState {
  if (n.is_draft) return 'draft';
  if (!n.is_active) return 'inactive';
  if (n.expires_at && new Date(n.expires_at).getTime() <= now.getTime()) return 'expired';
  if (n.publish_at && new Date(n.publish_at).getTime() > now.getTime()) return 'scheduled';
  return 'live';
}

export type SendMode = 'now' | 'draft' | 'schedule';

const MIN_LEAD_MS = 60_000; // a schedule must be at least a minute ahead
const MAX_LEAD_MS = 366 * 24 * 3600_000;

export type ResolvedSend =
  | { ok: true; is_draft: boolean; publish_at: string | null }
  | { ok: false; error: string };

/** Turns the composer's choice into the stored fields, rejecting impossible schedules. */
export function resolveSend(mode: SendMode, publishAt: Date | null, now: Date = new Date()): ResolvedSend {
  if (mode === 'draft') return { ok: true, is_draft: true, publish_at: publishAt ? publishAt.toISOString() : null };
  if (mode === 'now') return { ok: true, is_draft: false, publish_at: null };
  if (!publishAt || Number.isNaN(publishAt.getTime())) return { ok: false, error: 'সময় নির্ধারণ করুন' };
  const lead = publishAt.getTime() - now.getTime();
  if (lead < MIN_LEAD_MS) return { ok: false, error: 'নির্ধারিত সময় কমপক্ষে ১ মিনিট পরে হতে হবে' };
  if (lead > MAX_LEAD_MS) return { ok: false, error: 'নির্ধারিত সময় ১ বছরের মধ্যে হতে হবে' };
  return { ok: true, is_draft: false, publish_at: publishAt.toISOString() };
}

/** An expiry only makes sense after the moment the announcement goes live. */
export function expiryAfterPublish(expiresAt: Date | null, publishAt: Date | null, now: Date = new Date()): string | null {
  if (!expiresAt) return null;
  const start = publishAt && publishAt.getTime() > now.getTime() ? publishAt : now;
  return expiresAt.getTime() > start.getTime() ? null : 'মেয়াদ শেষের সময় প্রকাশের পরে হতে হবে';
}
