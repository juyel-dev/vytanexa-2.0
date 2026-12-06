import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeReport, detectAnomalies, formatReport, median, type ActionLite } from './agent-report.ts';

const names = new Map([['t1', 'hermes'], ['t2', 'other']]);
const mk = (o: Partial<ActionLite> = {}): ActionLite => ({
  token_id: 't1', operation: 'polls.create', tier: 'standard', mode: 'approve', status: 'executed',
  created_at: '2026-11-20T10:00:00Z', decided_at: '2026-11-20T10:10:00Z', ...o,
});

test('median', () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 10]), 2.5);
});

test('computeReport counts outcomes, approval rate and decision time', () => {
  const rows = [
    mk(), mk({ decided_at: '2026-11-20T10:30:00Z' }), mk({ status: 'declined' }), mk({ status: 'failed' }),
    mk({ mode: 'allow', decided_at: '2026-11-20T10:00:00Z' }), mk({ status: 'pending', decided_at: null }),
    mk({ status: 'expired', decided_at: null }), mk({ token_id: 't2', operation: 'x.y' }),
  ];
  const r = computeReport(rows, names);
  assert.equal(r.total, 8);
  assert.equal(r.autoAllowed, 1);
  assert.equal(r.approved, 4); // 3 executed + 1 failed in approve mode (incl. t2)
  assert.equal(r.declined, 1);
  assert.equal(r.failed, 1);
  assert.equal(r.pending, 1);
  assert.equal(r.expired, 1);
  assert.equal(r.approvalRate, 4 / 5);
  assert.equal(r.medianDecisionMinutes, 10);
  assert.equal(r.topOperations[0]?.operation, 'polls.create');
  assert.equal(r.byToken[0]?.name, 'hermes');
});

test('computeReport on nothing', () => {
  const r = computeReport([], names);
  assert.equal(r.total, 0);
  assert.equal(r.approvalRate, null);
  assert.equal(r.medianDecisionMinutes, null);
});

const base = { last24h: [] as ActionLite[], baselineDailyAvg: 2, pendingNow: 0, maxPending: 50, tokenNames: names, usageToday: [] };

test('no anomalies when quiet', () => assert.deepEqual(detectAnomalies(base), []));

test('spike needs volume and a 3x jump', () => {
  assert.equal(detectAnomalies({ ...base, last24h: Array.from({ length: 14 }, () => mk()) }).length, 0);
  const a = detectAnomalies({ ...base, last24h: Array.from({ length: 16 }, () => mk()) });
  assert.ok(a.some((x) => x.code === 'spike'));
  assert.equal(detectAnomalies({ ...base, baselineDailyAvg: 10, last24h: Array.from({ length: 16 }, () => mk()) }).some((x) => x.code === 'spike'), false);
});

test('repeated declines and failure rate are per token', () => {
  const declines = Array.from({ length: 5 }, () => mk({ status: 'declined' }));
  assert.ok(detectAnomalies({ ...base, last24h: declines }).some((x) => x.code === 'repeated_declines' && /hermes/.test(x.message)));
  const fails = [...Array.from({ length: 3 }, () => mk({ status: 'failed' })), ...Array.from({ length: 2 }, () => mk())];
  assert.ok(detectAnomalies({ ...base, last24h: fails }).some((x) => x.code === 'high_failure_rate'));
  const fine = [...Array.from({ length: 1 }, () => mk({ status: 'failed' })), ...Array.from({ length: 5 }, () => mk())];
  assert.equal(detectAnomalies({ ...base, last24h: fine }).some((x) => x.code === 'high_failure_rate'), false);
});

test('queue and quota thresholds', () => {
  assert.ok(detectAnomalies({ ...base, pendingNow: 40 }).some((x) => x.code === 'queue_near_cap'));
  assert.equal(detectAnomalies({ ...base, pendingNow: 39 }).length, 0);
  assert.ok(detectAnomalies({ ...base, usageToday: [{ tokenId: 't1', actions: 160, cap: 200 }] }).some((x) => x.code === 'quota_high'));
  assert.equal(detectAnomalies({ ...base, usageToday: [{ tokenId: 't1', actions: 100, cap: 200 }] }).length, 0);
});

test('formatReport is readable', () => {
  const text = formatReport(computeReport([mk()], names), 7);
  assert.match(text, /গত 7 দিন/);
  assert.match(text, /polls\.create ×1/);
});
