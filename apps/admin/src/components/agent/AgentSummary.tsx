import type { Report } from '@/lib/agent-report';
import { formatMinutes, formatPercent } from '@/lib/agent-format';
import { copy } from './copy';

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'danger' }) {
  return (
    <div className="rounded-lg border border-admin-border bg-white px-4 py-3">
      <div className={`text-[22px] font-semibold leading-tight ${tone === 'danger' ? 'text-emergency-700' : 'text-neutral-900'}`}>{value}</div>
      <div className="mt-0.5 text-admin-small text-neutral-500">{label}</div>
    </div>
  );
}

export function AgentSummary({ report }: { report: Report }) {
  const c = copy.summary;
  return (
    <section aria-label={c.heading}>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-admin-h3 text-neutral-900">{c.heading}</h2>
        <p className="text-admin-small text-neutral-500">
          {c.approvalRate}: <b className="text-neutral-800">{formatPercent(report.approvalRate)}</b>
          <span aria-hidden> · </span>
          {c.medianDecision}: <b className="text-neutral-800">{report.medianDecisionMinutes === null ? '—' : formatMinutes(report.medianDecisionMinutes)}</b>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label={c.proposed} value={report.total} />
        <Stat label={c.autoRun} value={report.autoAllowed} />
        <Stat label={c.approved} value={report.approved} />
        <Stat label={c.declined} value={report.declined} />
        <Stat label={c.failed} value={report.failed} tone={report.failed > 0 ? 'danger' : undefined} />
      </div>
      <p className="mt-2 text-admin-small text-neutral-500">{c.footnote}</p>
    </section>
  );
}
