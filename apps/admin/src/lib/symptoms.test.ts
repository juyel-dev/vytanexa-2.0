import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanItemList,
  compactLocalized,
  coverImageProblem,
  dedupeIds,
  itemsFromJson,
  localizedFromJson,
  matchesSymptomSearch,
  mergeTranslations,
  planCategoryLinks,
  symptomTitle,
} from './symptoms.ts';
import { symptomCreateSchema, symptomUpdateSchema } from './validations/symptoms.ts';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

test('compactLocalized trims and omits empty locales (so the web falls back instead of rendering blank)', () => {
  assert.deepEqual(compactLocalized({ bn: ' জ্বর ', en: '', hi: '   ' }), { bn: 'জ্বর' });
  assert.deepEqual(compactLocalized({ bn: 'a', en: 'b', hi: 'c', ur: 'x' } as never), { bn: 'a', en: 'b', hi: 'c' });
  assert.deepEqual(compactLocalized({}), {});
});

test('mergeTranslations keeps unmanaged locales, replaces managed ones and lets a cleared field disappear', () => {
  const existing = { bn: 'পুরনো', en: 'Old', ur: 'اردو' };
  assert.deepEqual(mergeTranslations(existing, { bn: 'নতুন', en: '', hi: 'नया' }), { ur: 'اردو', bn: 'নতুন', hi: 'नया' });
  assert.deepEqual(mergeTranslations(null, { bn: 'x' }), { bn: 'x' });
  assert.deepEqual(mergeTranslations('junk', { bn: 'x' }), { bn: 'x' });
  assert.deepEqual(mergeTranslations(['a'], { bn: 'x' }), { bn: 'x' });
});

test('cleanItemList drops empty items, compacts the rest and caps at 20', () => {
  assert.deepEqual(cleanItemList([{ bn: ' কারণ ', en: '' }, { bn: '', en: '  ', hi: '' }, { en: 'Cause' }]), [
    { bn: 'কারণ' },
    { en: 'Cause' },
  ]);
  const many = Array.from({ length: 30 }, (_, i) => ({ bn: `আইটেম ${i}` }));
  assert.equal(cleanItemList(many).length, 20);
});

test('localizedFromJson / itemsFromJson tolerate malformed data', () => {
  assert.deepEqual(localizedFromJson({ bn: 'ক', en: 5, hi: null }), { bn: 'ক', en: '', hi: '' });
  assert.deepEqual(localizedFromJson(null), { bn: '', en: '', hi: '' });
  assert.deepEqual(localizedFromJson(['x']), { bn: '', en: '', hi: '' });
  assert.deepEqual(itemsFromJson([{ bn: 'a' }, null, 'x']), [
    { bn: 'a', en: '', hi: '' },
    { bn: '', en: '', hi: '' },
    { bn: '', en: '', hi: '' },
  ]);
  assert.deepEqual(itemsFromJson({ not: 'an array' }), []);
});

test('symptomTitle falls back bn → en → hi → slug; search covers every language and the slug', () => {
  assert.equal(symptomTitle({ title_translations: { bn: 'জ্বর', en: 'Fever' }, slug: 'fever' }), 'জ্বর');
  assert.equal(symptomTitle({ title_translations: { bn: '', en: 'Fever' }, slug: 'fever' }), 'Fever');
  assert.equal(symptomTitle({ title_translations: { hi: 'बुखार' }, slug: 'fever' }), 'बुखार');
  assert.equal(symptomTitle({ title_translations: {}, slug: 'fever' }), 'fever');
  const row = { title_translations: { bn: 'মাথাব্যথা', en: 'Headache' }, slug: 'headache-1' };
  assert.equal(matchesSymptomSearch(row, ''), true);
  assert.equal(matchesSymptomSearch(row, 'HEAD'), true);
  assert.equal(matchesSymptomSearch(row, 'মাথা'), true);
  assert.equal(matchesSymptomSearch(row, 'headache-1'), true);
  assert.equal(matchesSymptomSearch(row, 'fever'), false);
});

test('coverImageProblem accepts the hosts the web can render and rejects the rest', () => {
  for (const ok of [
    '',
    '   ',
    'https://i.ibb.co/abc/img.jpg',
    'https://images.unsplash.com/photo-1',
    'https://picsum.photos/200',
    'https://placehold.co/600x400',
    'https://via.placeholder.com/600',
    'https://abc.placeholder.com/x.png',
    'https://myproj.supabase.co/storage/v1/object/public/covers/a.png',
  ]) {
    assert.equal(coverImageProblem(ok), null, ok);
  }
  for (const bad of [
    'http://i.ibb.co/a.jpg', // not https
    'javascript:alert(1)',
    'not a url',
    'https://evil.example.com/a.png',
    'https://i.ibb.co.evil.com/a.png', // look-alike suffix
    'https://a.b.supabase.co/storage/v1/object/public/x.png', // two labels: not matched by "*"
    'https://myproj.supabase.co/rest/v1/secret', // not the public storage path
    'https://supabase.co/storage/v1/object/public/x.png', // no subdomain label
  ]) {
    assert.notEqual(coverImageProblem(bad), null, bad);
  }
});

test('dedupeIds keeps first occurrence order', () => {
  assert.deepEqual(dedupeIds(['b', 'a', 'b', 'c', 'a']), ['b', 'a', 'c']);
});

test('planCategoryLinks: add, remove, reorder, no-op', () => {
  assert.deepEqual(planCategoryLinks([], ['a', 'b']), {
    rows: [{ category_id: 'a', display_order: 0 }, { category_id: 'b', display_order: 1 }],
    removeIds: [],
    changed: true,
  });
  const removed = planCategoryLinks(['a', 'b', 'c'], ['c', 'a']);
  assert.deepEqual(removed.removeIds, ['b']);
  assert.deepEqual(removed.rows, [{ category_id: 'c', display_order: 0 }, { category_id: 'a', display_order: 1 }]);
  assert.equal(removed.changed, true);
  assert.equal(planCategoryLinks(['a', 'b'], ['b', 'a']).changed, true); // order only
  assert.equal(planCategoryLinks(['a', 'b'], ['a', 'b']).changed, false);
  assert.equal(planCategoryLinks(['a', 'b'], ['a', 'b', 'a']).changed, false); // duplicate in input ignored
  assert.deepEqual(planCategoryLinks(['a'], []), { rows: [], removeIds: ['a'], changed: true });
});

test('create schema: only the Bengali title is required', () => {
  assert.equal(symptomCreateSchema.safeParse({}).success, false);
  assert.equal(symptomCreateSchema.safeParse({ title_translations: { en: 'Fever' } }).success, false);
  const ok = symptomCreateSchema.safeParse({ title_translations: { bn: ' জ্বর ' } });
  assert.equal(ok.success, true);
  if (ok.success) assert.equal(ok.data.title_translations.bn, 'জ্বর');
});

test('schemas reject bad slugs lengths, covers, orders, category ids and long text', () => {
  const base = { title_translations: { bn: 'জ্বর' } };
  assert.equal(symptomCreateSchema.safeParse({ ...base, slug: 'x'.repeat(81) }).success, false);
  assert.equal(symptomCreateSchema.safeParse({ ...base, cover_image_url: 'https://evil.example.com/a.png' }).success, false);
  assert.equal(symptomCreateSchema.safeParse({ ...base, cover_image_url: null }).success, true);
  assert.equal(symptomCreateSchema.safeParse({ ...base, display_order: -1 }).success, false);
  assert.equal(symptomCreateSchema.safeParse({ ...base, display_order: 1.5 }).success, false);
  assert.equal(symptomCreateSchema.safeParse({ ...base, display_order: 100001 }).success, false);
  assert.equal(symptomCreateSchema.safeParse({ ...base, category_ids: ['nope'] }).success, false);
  assert.equal(symptomCreateSchema.safeParse({ ...base, category_ids: [UUID_A, UUID_B] }).success, true);
  assert.equal(
    symptomCreateSchema.safeParse({ ...base, category_ids: Array.from({ length: 21 }, () => UUID_A) }).success,
    false
  );
  assert.equal(symptomCreateSchema.safeParse({ title_translations: { bn: 'x'.repeat(201) } }).success, false);
  assert.equal(
    symptomCreateSchema.safeParse({ ...base, description_translations: { bn: 'x'.repeat(5001) } }).success,
    false
  );
  assert.equal(
    symptomCreateSchema.safeParse({ ...base, common_causes_translations: [{ bn: 'x'.repeat(501) }] }).success,
    false
  );
});

test('schemas clean the item lists (empty items dropped, whitespace trimmed)', () => {
  const parsed = symptomCreateSchema.safeParse({
    title_translations: { bn: 'জ্বর' },
    common_causes_translations: [{ bn: ' সংক্রমণ ' }, { bn: '', en: '' }],
  });
  assert.equal(parsed.success, true);
  if (parsed.success) assert.deepEqual(parsed.data.common_causes_translations, [{ bn: 'সংক্রমণ' }]);
  assert.equal(
    symptomCreateSchema.safeParse({
      title_translations: { bn: 'জ্বর' },
      when_to_see_doctor_translations: Array.from({ length: 21 }, () => ({ bn: 'x' })),
    }).success,
    false
  );
});

test('update schema: every field optional, but a present title still needs Bengali', () => {
  assert.equal(symptomUpdateSchema.safeParse({}).success, true);
  assert.equal(symptomUpdateSchema.safeParse({ is_active: false }).success, true);
  assert.equal(symptomUpdateSchema.safeParse({ is_active: 'no' }).success, false);
  assert.equal(symptomUpdateSchema.safeParse({ title_translations: { bn: '', en: 'Fever' } }).success, false);
  assert.equal(symptomUpdateSchema.safeParse({ category_ids: [] }).success, true);
});
