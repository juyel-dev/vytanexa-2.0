import type { Agreement } from '@/lib/moderation-agreement';
import { autopilotReady, READY_MIN_RATE, READY_MIN_SAMPLES } from '@/lib/moderation-agreement';
import { formatPercent } from '@/lib/agent-format';
import { CARD } from './tones';
import { copy } from './copy';

export function ShadowInsights({ agreement }: { agreement: Agreement[] }) {
  const rows = agreement.filter((a) => a.suggested > 0);
  if (rows.length === 0) return null;
  const c = copy.shadow;
  return (
    <section className={`${CARD} p-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-admin-h2 text-neutral-900">{c.heading}</h2>
        <span className="text-admin-small text-neutral-500">{c.period}</span>
      </div>
      <p className="mt-1 text-admin-small text-neutral-600">{c.body(READY_MIN_SAMPLES, Math.round(READY_MIN_RATE * 100))}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-admin-small">
          <thead className="text-neutral-500">
            <tr>
              <th className="py-1.5 pr-3 font-medium">{c.type}</th>
              <th className="px-3 font-medium">{c.suggested}</th>
              <th className="px-3 font-medium">{c.decided}</th>
              <th className="px-3 font-medium">{c.agreement}</th>
              <th className="px-3 font-medium">{c.wrongApprovals}</th>
              <th className="px-3 font-medium">{c.waiting}</th>
              <th className="pl-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.type} className="border-t border-neutral-100">
                <td className="py-2 pr-3 font-medium text-neutral-900">{c.types[a.type]}</td>
                <td className="px-3">{a.suggested}</td>
                <td className="px-3">{a.decided}</td>
                <td className="px-3">{formatPercent(a.rate)}</td>
                <td className={`px-3 ${a.falseApprove > 0 ? 'font-semibold text-emergency-700' : ''}`}>{a.falseApprove}</td>
                <td className="px-3">{a.open}</td>
                <td className="pl-3">
                  <span className={autopilotReady(a) ? 'font-medium text-life-700' : 'text-neutral-500'}>{autopilotReady(a) ? c.ready : c.needsData}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
