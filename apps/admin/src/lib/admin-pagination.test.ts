import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_PAGE_SIZE, buildAdminPageHref, clampAdminPage, getAdminPageRange, parseAdminPage } from './admin-pagination.ts';

test('page parser accepts positive integers and defaults invalid values to page one', () => {
  assert.equal(parseAdminPage('3'), 3);
  assert.equal(parseAdminPage(undefined), 1);
  assert.equal(parseAdminPage('0'), 1);
  assert.equal(parseAdminPage('-2'), 1);
  assert.equal(parseAdminPage('2.5'), 1);
  assert.equal(parseAdminPage('nope'), 1);
  assert.equal(parseAdminPage(['4', '5']), 4);
});

test('page ranges are bounded and zero-based for Supabase range()', () => {
  assert.deepEqual(getAdminPageRange(1), { from: 0, to: ADMIN_PAGE_SIZE - 1 });
  assert.deepEqual(getAdminPageRange(3, 10), { from: 20, to: 29 });
});

test('out-of-range pages clamp to the last available page without breaking empty lists', () => {
  assert.equal(clampAdminPage(99, 51, 25), 3);
  assert.equal(clampAdminPage(0, 51, 25), 1);
  assert.equal(clampAdminPage(99, 0, 25), 1);
});


test('page links preserve active filters and remove page one from the URL', () => {
  assert.equal(buildAdminPageHref('/moderation/reviews', 3, { status: 'approved' }), '/moderation/reviews?status=approved&page=3');
  assert.equal(buildAdminPageHref('/notifications', 1, { tab: 'personal', page: '8' }), '/notifications?tab=personal');
  assert.equal(buildAdminPageHref('/subscriptions', 2, { tab: 'entities' }), '/subscriptions?tab=entities&page=2');
});
