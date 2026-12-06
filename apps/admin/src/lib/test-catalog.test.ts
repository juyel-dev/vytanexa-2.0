import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesTestSearch, normalizeAliases, parseAliasInput, sortCatalog, suggestCanonicalKey, testName } from './test-catalog.ts';
import { testCreateSchema, testUpdateSchema } from './validations/test-catalog.ts';

test('aliases are trimmed, de-duplicated case-insensitively and empties dropped', () => {
  assert.deepEqual(normalizeAliases([' CBC ', 'cbc', '', '  blood   count ', 'Blood Count']), ['CBC', 'blood count']);
  assert.deepEqual(normalizeAliases(null), []);
  assert.deepEqual(parseAliasInput('সিবিসি, CBC\nblood count,,'), ['সিবিসি', 'CBC', 'blood count']);
});

test('testName falls back bn -> en -> hi -> key', () => {
  assert.equal(testName({ canonical_key: 'cbc', name_translations: { bn: 'রক্ত', en: 'Blood' } }), 'রক্ত');
  assert.equal(testName({ canonical_key: 'cbc', name_translations: { bn: ' ', en: 'Blood' } }), 'Blood');
  assert.equal(testName({ canonical_key: 'cbc', name_translations: null }), 'cbc');
});

test('search matches key, any locale, alias and category', () => {
  const row = { canonical_key: 'xray_chest', name_translations: { bn: 'বুকের এক্সরে', en: 'Chest X-ray' }, aliases: ['CXR'], category: 'Radiology' };
  for (const q of ['xray', 'বুকের', 'chest x', 'cxr', 'radio', '  ']) assert.equal(matchesTestSearch(row, q), true, q);
  assert.equal(matchesTestSearch(row, 'mri'), false);
});

test('catalog sorts popular first, then display order, then name', () => {
  const rows = [
    { canonical_key: 'c', name_translations: { en: 'C' }, is_popular: false, display_order: 0 },
    { canonical_key: 'b', name_translations: { en: 'B' }, is_popular: true, display_order: 5 },
    { canonical_key: 'a', name_translations: { en: 'A' }, is_popular: true, display_order: 1 },
  ];
  assert.deepEqual(sortCatalog(rows).map((r) => r.canonical_key), ['a', 'b', 'c']);
});

test('canonical key suggestion is a valid key or empty', () => {
  assert.equal(suggestCanonicalKey('Chest X-ray (PA)'), 'chest_x_ray_pa');
  assert.equal(suggestCanonicalKey('বুক'), '');
});

test('create schema validates key, requires a Bengali name and normalises aliases', () => {
  const ok = testCreateSchema.safeParse({ canonical_key: 'cbc', name_translations: { bn: ' সিবিসি ' }, aliases: ['CBC', 'cbc'] });
  assert.ok(ok.success);
  assert.deepEqual(ok.data.aliases, ['CBC']);
  assert.equal(ok.data.name_translations.bn, 'সিবিসি');
  assert.equal(ok.data.is_popular, false);
  assert.equal(testCreateSchema.safeParse({ canonical_key: 'CBC test', name_translations: { bn: 'x' } }).success, false);
  assert.equal(testCreateSchema.safeParse({ canonical_key: 'cbc', name_translations: { bn: '  ' } }).success, false);
  assert.equal(testCreateSchema.safeParse({ canonical_key: 'cbc', name_translations: { bn: 'x' }, display_order: 1.5 }).success, false);
});

test('update schema is partial, strict and never accepts canonical_key', () => {
  assert.ok(testUpdateSchema.safeParse({ is_popular: true }).success);
  assert.equal(testUpdateSchema.safeParse({ canonical_key: 'new_key' }).success, false);
  assert.equal(testUpdateSchema.safeParse({ display_order: -1 }).success, false);
  assert.equal(testUpdateSchema.safeParse({ name_translations: { bn: '' } }).success, false);
  const many = Array.from({ length: 21 }, (_, i) => `a${i}`);
  assert.equal(testUpdateSchema.safeParse({ aliases: many }).success, false);
});
