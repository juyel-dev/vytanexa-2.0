import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_PAGE_SLUGS,
  INFORMATION_SUPPORT_PAGE_SLUGS,
  excludeBuiltInPages,
  getInformationSupportGroup,
} from './queries/more-page.ts';

const page = (slug: string) => ({ slug, title: slug, menu_icon: null });

test('built-in slugs remain aligned with the lead decision (#149)', () => {
  assert.deepEqual([...BUILT_IN_PAGE_SLUGS], ['support', 'terms', 'privacy', 'report-wrong-info', 'list-your-practice']);
});

test('reserved Information & Support pages are not duplicated in generic custom pages', () => {
  const pages = [...BUILT_IN_PAGE_SLUGS, ...INFORMATION_SUPPORT_PAGE_SLUGS].map(page);
  assert.deepEqual(excludeBuiltInPages(pages), []);
});

test('ordinary admin-managed pages stay in their original menu order', () => {
  const pages = [page('about-us'), page('terms'), page('health-camps'), page('support'), page('faq')];
  assert.deepEqual(excludeBuiltInPages(pages).map((p) => p.slug), ['about-us', 'health-camps']);
});

test('reserved page slugs map to the correct Information & Support groups', () => {
  assert.equal(getInformationSupportGroup('about-vytanexa'), 'about');
  assert.equal(getInformationSupportGroup('FAQ'), 'help');
  assert.equal(getInformationSupportGroup('user-guide'), 'help');
  assert.equal(getInformationSupportGroup('copyright-notice'), 'legal');
  assert.equal(getInformationSupportGroup('whats-new'), 'updates');
  assert.equal(getInformationSupportGroup('changelog'), 'updates');
  assert.equal(getInformationSupportGroup('about-us'), null);
});

test('slug matching ignores case and surrounding spaces but not partial matches', () => {
  const pages = [page('Terms'), page(' privacy '), page('terms-and-conditions'), page('support-us'), page('faq')];
  assert.deepEqual(excludeBuiltInPages(pages).map((p) => p.slug), ['terms-and-conditions', 'support-us']);
});

test('empty input and input that is not mutated', () => {
  assert.deepEqual(excludeBuiltInPages([]), []);
  const pages = [page('terms'), page('faq')];
  excludeBuiltInPages(pages);
  assert.equal(pages.length, 2);
});
