import { TIER_META } from '@/lib/agent-labels';
import type { Tier } from '@/lib/agent-types';
import { TIER_PILL } from './tones';

export function TierBadge({ tier }: { tier: Tier }) {
  return (
    <span
      title={TIER_META[tier].hint}
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-medium ring-1 ${TIER_PILL[tier]}`}
    >
      {TIER_META[tier].label}
    </span>
  );
}
