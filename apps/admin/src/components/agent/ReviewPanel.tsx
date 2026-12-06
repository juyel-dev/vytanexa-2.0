import { AlertTriangle, Trash2 } from 'lucide-react';
import type { Review } from '@/lib/agent-review';
import { copy } from './copy';

function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  const t = typeof v === 'string' ? v : JSON.stringify(v);
  return t.length > 160 ? `${t.slice(0, 160)}…` : t;
}

function fullValue(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const t = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
  return t.length > 160 ? t : undefined;
}

/** What approving would change: banners for risky states, then a field-by-field before/after. */
export function ReviewPanel({ review }: { review: Review }) {
  const c = copy.review;
  const changedCount = review.diff.filter((d) => d.changed).length;
  return (
    <div className="flex flex-col gap-2">
      {review.target_missing && (
        <div role="alert" className="flex gap-2 rounded-md border border-emergency-200 bg-emergency-50 p-2.5 text-admin-small text-emergency-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{c.missing}</span>
        </div>
      )}
      {review.stale && !review.target_missing && (
        <div role="alert" className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-admin-small text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{c.stale(review.stale_keys)}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-admin-small text-neutral-600">
        {review.kind === 'delete' && (
          <span className="inline-flex items-center gap-1 font-medium text-emergency-700">
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> {c.willDelete}
          </span>
        )}
        {review.kind === 'create' && <span className="font-medium text-neutral-800">{c.willCreate}</span>}
        {review.kind === 'update' && <span className="font-medium text-neutral-800">{c.changes(changedCount)}</span>}
        {review.label && (
          <span>
            {c.target}: <b className="text-neutral-900">{review.label}</b>
          </span>
        )}
      </div>

      {review.diff.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-neutral-200">
          <table className="w-full text-left text-admin-small">
            <thead className="bg-neutral-50 text-neutral-500">
              <tr>
                <th className="px-3 py-1.5 font-medium">{c.field}</th>
                {review.kind !== 'create' && <th className="px-3 py-1.5 font-medium">{c.current}</th>}
                <th className="px-3 py-1.5 font-medium">{review.kind === 'create' ? c.value : c.proposed}</th>
              </tr>
            </thead>
            <tbody>
              {review.diff.map((d) => (
                <tr key={d.key} className={`border-t border-neutral-100 ${d.changed ? 'bg-life-50/60' : ''}`}>
                  <td className="whitespace-nowrap px-3 py-1.5 font-mono text-neutral-700">{d.key}</td>
                  {review.kind !== 'create' && (
                    <td className="break-all px-3 py-1.5 text-neutral-600" title={fullValue(d.before)}>
                      {d.before_known ? formatValue(d.before) : c.unknown}
                    </td>
                  )}
                  <td className="break-all px-3 py-1.5 text-neutral-900" title={fullValue(d.after)}>
                    {d.changed ? formatValue(d.after) : <span className="text-neutral-400">{c.unchanged}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
