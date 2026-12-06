import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedTabs, parsePage, parseTab, tabHref } from './agent-page.ts';

test('parseTab falls back to approvals for unknown values', () => {
  assert.equal(parseTab(undefined, true), 'approvals');
  assert.equal(parseTab('nope', true), 'approvals');
  assert.equal(parseTab('history', false), 'history');
  assert.equal(parseTab(['access', 'history'], true), 'access');
});

test('regular admins can never open the access tab', () => {
  assert.equal(parseTab('access', false), 'approvals');
  assert.ok(!allowedTabs(false).includes('access'));
  assert.ok(allowedTabs(true).includes('access'));
});

test('parsePage is strict', () => {
  assert.equal(parsePage('3'), 3);
  for (const bad of [undefined, '', '0', '-2', 'abc', '1.5x', '99999']) assert.equal(parsePage(bad), 1);
});

test('tabHref builds canonical URLs', () => {
  assert.equal(tabHref('approvals'), '/agent');
  assert.equal(tabHref('access'), '/agent?tab=access');
  assert.equal(tabHref('history'), '/agent?tab=history');
  assert.equal(tabHref('history', 3), '/agent?tab=history&page=3');
  assert.equal(tabHref('history', 1), '/agent?tab=history');
});
