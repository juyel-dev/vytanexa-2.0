import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_SECONDS_REQUIRED,
  IGNORE_COOLDOWN_MS,
  ignoreBackoffMs,
  backoffMs,
  beginVisit,
  calculateInstallRibbonBottomOffset,
  initialNudgeState,
  isDue,
  isInstallRibbonRoute,
  isMeaningfulRoute,
  markInstalled,
  nextAllowedAt,
  parseNudgeState,
  recordExplicitDecline,
  recordIgnoredImpression,
  recordInstallInterest,
  recordMeaningfulVisit,
  recordPromptShown,
} from './install-nudge.ts';

const DAY = 24 * 60 * 60 * 1000;
const readyState = () => {
  let state = beginVisit(initialNudgeState(), 'visit-1', 1_000);
  state = recordMeaningfulVisit(state, 'visit-1');
  state = beginVisit(state, 'visit-2', 2_000);
  state = recordMeaningfulVisit(state, 'visit-2');
  return { ...state, activeSeconds: ACTIVE_SECONDS_REQUIRED };
};

test('first visit alone is never eligible, even with long active time', () => {
  let state = beginVisit(initialNudgeState(), 'visit-1', 0);
  state = recordMeaningfulVisit(state, 'visit-1');
  state = { ...state, activeSeconds: 10_000 };
  assert.equal(isDue(state, DAY * 10, 'visit-1'), false);
});

test('requires two distinct meaningful visits and enough active seconds', () => {
  let state = beginVisit(initialNudgeState(), 'visit-1', 0);
  state = recordMeaningfulVisit(state, 'visit-1');
  state = recordMeaningfulVisit(state, 'visit-1');
  assert.equal(state.meaningfulVisits, 1);
  state = beginVisit(state, 'visit-2', DAY);
  assert.equal(isDue({ ...state, activeSeconds: ACTIVE_SECONDS_REQUIRED }, DAY, 'visit-2'), false);
  state = recordMeaningfulVisit(state, 'visit-2');
  assert.equal(isDue({ ...state, activeSeconds: ACTIVE_SECONDS_REQUIRED - 1 }, DAY, 'visit-2'), false);
  assert.equal(isDue({ ...state, activeSeconds: ACTIVE_SECONDS_REQUIRED }, DAY, 'visit-2'), true);
});

test('explicit decline cooldown is 7, 14, then 30 days forever', () => {
  assert.deepEqual([1, 2, 3, 4, 10].map((n) => backoffMs(n) / DAY), [7, 14, 30, 30, 30]);
  const now = 50_000;
  let state = recordExplicitDecline(readyState(), now);
  assert.equal(nextAllowedAt(state), now + 7 * DAY);
  state = recordExplicitDecline(state, now + DAY);
  assert.equal(nextAllowedAt(state), now + DAY + 14 * DAY);
  state = recordExplicitDecline(state, now + 2 * DAY);
  assert.equal(nextAllowedAt(state), now + 2 * DAY + 30 * DAY);
});

test('ignored impression does not increment explicit declines and has its own 7-day policy', () => {
  const now = 10_000;
  const state = recordIgnoredImpression(readyState(), now);
  assert.equal(state.explicitDeclines, 0);
  assert.equal(state.ignoredImpressions, 1);
  assert.equal(nextAllowedAt(state), now + IGNORE_COOLDOWN_MS);
});

test('iOS guide interest is not a decline and suppresses another prompt in the same visit', () => {
  const state = recordInstallInterest(readyState(), 10_000);
  assert.equal(state.explicitDeclines, 0);
  assert.equal(isDue(state, 10_000 + DAY, state.currentVisitId!), false);
});

test('a shown prompt is offered at most once per visit', () => {
  const state = readyState();
  const shown = recordPromptShown(state, state.currentVisitId!, 10_000);
  assert.equal(isDue(shown, 10_001, state.currentVisitId!), false);
});

test('installed state permanently suppresses automatic prompts', () => {
  const state = markInstalled(readyState());
  assert.equal(isDue(state, 100_000, state.currentVisitId!), false);
});

test('v2 Later count migrates conservatively because it included auto-hidden prompts', () => {
  const migrated = parseNudgeState(JSON.stringify({
    visits: 5,
    laters: 2,
    lastLaterAt: 1234,
    lastLaterVisit: 4,
  }));
  assert.equal(migrated?.explicitDeclines, 0);
  assert.equal(migrated?.lastExplicitDeclineAt, null);
  assert.equal(migrated?.ignoredImpressions, 2);
  assert.equal(migrated?.lastIgnoredAt, 1234);
  assert.equal(migrated?.meaningfulVisits, 0);
});

test('state parser rejects malformed v3 data', () => {
  assert.equal(parseNudgeState('not-json'), null);
  assert.equal(parseNudgeState(JSON.stringify({ version: 3, explicitDeclines: -1 })), null);
});

test('install ribbon is limited to normal main-app routes', () => {
  for (const path of [
    '/', '/account', '/community/qa/question-1', '/doctors/doctor-1',
    '/health/lab-tests/cbc', '/health/blood-services', '/hospitals/hospital-1',
    '/more', '/notifications', '/search', '/settings', '/symptoms/fever',
  ]) assert.equal(isInstallRibbonRoute(path), true, path);

  for (const path of [
    '/emergency', '/emergency/blood', '/auth/login', '/offline',
    '/api/health', '/privacy', '/doctorsX',
  ]) assert.equal(isInstallRibbonRoute(path), false, path);
});

test('install ribbon bottom offset follows the measured surface top edge', () => {
  assert.equal(calculateInstallRibbonBottomOffset(600, 528), 80);
  assert.equal(calculateInstallRibbonBottomOffset(600, 516), 92);
  assert.equal(calculateInstallRibbonBottomOffset(600, null), null);
  assert.equal(calculateInstallRibbonBottomOffset(600, 700), 8);
});

test('isMeaningfulRoute counts discovery screens only', () => {
  for (const ok of ['/search', '/doctors', '/doctors/abc', '/hospitals', '/hospitals/xyz', '/symptoms', '/symptoms/fever', '/health/lab-tests', '/health/lab-tests/cbc']) {
    assert.equal(isMeaningfulRoute(ok), true, ok);
  }
  for (const no of ['/', '/more', '/notifications', '/doctorsX', '/community/qa', '/page/privacy', '/emergency', '/emergency/blood']) {
    assert.equal(isMeaningfulRoute(no), false, no);
  }
});

test('ignored impressions back off 7, 14, then 21 days without touching declines', () => {
  assert.deepEqual([1, 2, 3, 9].map((n) => ignoreBackoffMs(n) / DAY), [7, 14, 21, 21]);
  let state = recordIgnoredImpression(readyState(), 1_000);
  state = recordIgnoredImpression(state, 2_000);
  assert.equal(nextAllowedAt(state), 2_000 + 14 * DAY);
  assert.equal(state.explicitDeclines, 0);
});
