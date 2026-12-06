import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeSubmission,
  formatSubmissionValue,
  parsePageNumber,
  resolveSubmissionFilter,
  totalPages,
} from './page-submissions.ts';

test('resolveSubmissionFilter defaults to new and accepts the three filters', () => {
  assert.equal(resolveSubmissionFilter(undefined), 'new');
  assert.equal(resolveSubmissionFilter(''), 'new');
  assert.equal(resolveSubmissionFilter('junk'), 'new');
  assert.equal(resolveSubmissionFilter('handled'), 'handled');
  assert.equal(resolveSubmissionFilter('all'), 'all');
  assert.equal(resolveSubmissionFilter('new'), 'new');
  assert.equal(resolveSubmissionFilter(['handled', 'all']), 'handled');
});

test('parsePageNumber clamps junk, zero, negatives and absurd values', () => {
  assert.equal(parsePageNumber(undefined), 1);
  assert.equal(parsePageNumber('abc'), 1);
  assert.equal(parsePageNumber('0'), 1);
  assert.equal(parsePageNumber('-4'), 1);
  assert.equal(parsePageNumber('3'), 3);
  assert.equal(parsePageNumber('2.9'), 2);
  assert.equal(parsePageNumber('999999999'), 10_000);
  assert.equal(parsePageNumber(['5', '6']), 5);
});

test('totalPages is at least 1 and rounds up', () => {
  assert.equal(totalPages(0), 1);
  assert.equal(totalPages(-5), 1);
  assert.equal(totalPages(25), 1);
  assert.equal(totalPages(26), 2);
  assert.equal(totalPages(100, 10), 10);
});

test('formatSubmissionValue returns plain display text and never throws', () => {
  assert.equal(formatSubmissionValue('  hello  '), 'hello');
  assert.equal(formatSubmissionValue('   '), '—');
  assert.equal(formatSubmissionValue(null), '—');
  assert.equal(formatSubmissionValue(undefined), '—');
  assert.equal(formatSubmissionValue(true), 'হ্যাঁ');
  assert.equal(formatSubmissionValue(false), 'না');
  assert.equal(formatSubmissionValue(42), '42');
  assert.equal(formatSubmissionValue(Number.NaN), '—');
  assert.equal(formatSubmissionValue({ a: 1 }), '{"a":1}');
  assert.equal(formatSubmissionValue(['x', 'y']), '["x","y"]');
});

test('formatSubmissionValue keeps markup as inert text and clips huge values', () => {
  const script = '<script>alert(1)</script>';
  assert.equal(formatSubmissionValue(script), script); // not stripped or interpreted: React escapes it on render
  const long = formatSubmissionValue('x'.repeat(5000));
  assert.equal(long.length, 2001);
  assert.ok(long.endsWith('…'));
});

const blocks = [
  { type: 'hero', heading: 'x' },
  {
    type: 'report_form',
    fields: [
      { key: 'wrong_info', label: 'ভুল তথ্য কী?', field_type: 'text' },
      { key: 'urgent', label: 'জরুরি?', field_type: 'checkbox' },
      { key: 'note', label: '', field_type: 'text' },
    ],
  },
];

test('describeSubmission uses block labels in block order and fills blanks with a dash', () => {
  const rows = describeSubmission(blocks, 1, { urgent: true, wrong_info: 'ফোন নম্বর ভুল' });
  assert.deepEqual(rows, [
    { key: 'wrong_info', label: 'ভুল তথ্য কী?', value: 'ফোন নম্বর ভুল' },
    { key: 'urgent', label: 'জরুরি?', value: 'হ্যাঁ' },
    { key: 'note', label: 'note', value: '—' }, // empty label falls back to the key
  ]);
});

test('describeSubmission keeps keys the block no longer defines, labelled by key', () => {
  const rows = describeSubmission(blocks, 1, { wrong_info: 'a', old_field: 'b' });
  assert.deepEqual(rows.at(-1), { key: 'old_field', label: 'old_field', value: 'b' });
  assert.equal(rows.filter((r) => r.key === 'wrong_info').length, 1);
});

test('describeSubmission survives a missing, moved or non-form block and odd data', () => {
  assert.deepEqual(describeSubmission(blocks, 0, { a: 'x' }), [{ key: 'a', label: 'a', value: 'x' }]); // hero block
  assert.deepEqual(describeSubmission(blocks, 9, { a: 'x' }), [{ key: 'a', label: 'a', value: 'x' }]); // out of range
  assert.deepEqual(describeSubmission(null, 0, { a: 'x' }), [{ key: 'a', label: 'a', value: 'x' }]);
  assert.deepEqual(describeSubmission(blocks, 1, null).map((r) => r.value), ['—', '—', '—']);
  assert.deepEqual(describeSubmission(blocks, 1, ['not', 'an', 'object']).map((r) => r.value), ['—', '—', '—']);
  assert.deepEqual(describeSubmission([{ type: 'report_form', fields: [null, { key: 5 }, { key: '' }] }], 0, {}), []);
});

test('describeSubmission does not let a prototype-ish key corrupt the output', () => {
  const rows = describeSubmission(blocks, 1, JSON.parse('{"__proto__":"x","constructor":"y"}'));
  assert.ok(rows.some((r) => r.key === '__proto__' && r.value === 'x'));
  assert.ok(rows.some((r) => r.key === 'constructor' && r.value === 'y'));
});
