import { z } from 'zod';

/**
 * Shape returned by the `admin_analytics_summary` RPC (#144): every grouped total is computed
 * over the whole selected window inside the database, so nothing is truncated to a row sample.
 */
const entry = z.object({ id: z.string().uuid(), count: z.number().int().nonnegative() });

export const analyticsSummarySchema = z.object({
  daily: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), count: z.number().int().nonnegative() })),
  top_doctors: z.array(entry),
  top_searches: z.array(z.object({ query: z.string(), count: z.number().int().nonnegative() })),
  top_locations: z.array(entry),
});

export type AnalyticsSummary = z.infer<typeof analyticsSummarySchema>;

/** Throws a generic error (rendered by the dashboard error boundary) if the payload is malformed. */
export function parseAnalyticsSummary(raw: unknown): AnalyticsSummary {
  const parsed = analyticsSummarySchema.safeParse(raw);
  if (!parsed.success) throw new Error('Admin data could not be loaded. Please try again.');
  return parsed.data;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * One bucket per UTC day for the last `days` days (oldest first, today last), zero where there
 * were no events. Days outside the window are ignored.
 */
export function fillDaily(rows: readonly { date: string; count: number }[], days: number, now = Date.now()) {
  const byDate = new Map(rows.map((r) => [r.date, r.count]));
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(now - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10);
    return { date, count: byDate.get(date) ?? 0 };
  });
}
