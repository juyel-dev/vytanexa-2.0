/**
 * Tailwind class maps for the /agent page. They live under components/ (not
 * lib/) because Tailwind only scans src/app and src/components.
 */
import type { StatusTone } from '@/lib/agent-labels';
import type { StatusColor } from '@/components/ui/StatusBadge';
import type { Tier } from '@/lib/agent-types';

export const TIER_PILL: Record<Tier, string> = {
  standard: 'bg-neutral-100 text-neutral-700 ring-neutral-200',
  high: 'bg-amber-50 text-amber-800 ring-amber-200',
  critical: 'bg-emergency-50 text-emergency-700 ring-emergency-200',
};

export const TIER_ACCENT: Record<Tier, string> = {
  standard: '',
  high: 'border-l-4 border-l-amber-400',
  critical: 'border-l-4 border-l-emergency-500',
};

/** StatusBadge colours for each tone. */
export const TONE_TO_BADGE: Record<StatusTone, StatusColor> = {
  success: 'approved',
  danger: 'rejected',
  neutral: 'neutral',
  warning: 'pending',
  info: 'neutral',
};

export const FOCUS_RING = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600';

export const BTN_BASE = `inline-flex h-9 items-center justify-center rounded-md px-3 text-admin-body font-medium disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;
export const BTN_PRIMARY = `${BTN_BASE} bg-life-600 text-white hover:bg-life-700`;
export const BTN_DANGER = `${BTN_BASE} bg-emergency-600 text-white hover:bg-emergency-700`;
export const BTN_WARNING = `${BTN_BASE} bg-accent-500 text-white hover:bg-accent-600`;
export const BTN_SECONDARY = `${BTN_BASE} border border-admin-border bg-white text-neutral-800 hover:bg-neutral-50`;
export const BTN_LINK = `text-admin-small font-medium text-brand-700 underline-offset-2 hover:underline ${FOCUS_RING} rounded`;
export const INPUT = `h-9 rounded-md border border-neutral-300 bg-white px-3 text-admin-body text-neutral-900 placeholder:text-neutral-400 ${FOCUS_RING}`;
export const CARD = 'rounded-xl border border-admin-border bg-white shadow-sm';
