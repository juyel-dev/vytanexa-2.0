import test from 'node:test';
import assert from 'node:assert/strict';
import { maskEmail, maskPhone, redactAudit, REDACTED } from './audit-redact.ts';

test('maskPhone keeps only the last two digits', () => {
  assert.equal(maskPhone('9876543210'), '••••••••10');
  assert.equal(maskPhone('+91 98765-43210'), '•'.repeat(10) + '10');
  assert.equal(maskPhone('123'), '•••');
});

test('maskEmail keeps first letter and domain', () => {
  assert.equal(maskEmail('juyel@example.com'), 'j•••@example.com');
  assert.equal(maskEmail('nonsense'), '•••');
});

test('personal entities: phone, email and name are masked, other fields kept', () => {
  const out = redactAudit(
    { patient_name: 'Rahim Uddin', patient_phone: '9876543210', status: 'new', email: 'a@b.com' },
    'lead'
  ) as Record<string, unknown>;
  assert.equal(out.patient_name, 'R•••');
  assert.equal(out.patient_phone, '••••••••10');
  assert.equal(out.email, 'a•••@b.com');
  assert.equal(out.status, 'new');
});

test('review keeps the public display name but masks reviewer phone', () => {
  const out = redactAudit({ reviewer_name: 'Karim', reviewer_phone: '9000000099' }, 'review') as Record<string, unknown>;
  assert.equal(out.reviewer_name, 'Karim');
  assert.equal(out.reviewer_phone, '••••••••99');
});

test('public business contacts are kept for non-personal entities', () => {
  const out = redactAudit({ phone: '9876543210', whatsapp_number: '9876543211' }, 'doctor') as Record<string, unknown>;
  assert.equal(out.phone, '9876543210');
  assert.equal(out.whatsapp_number, '9876543211');
});

test('secrets are redacted in every entity, at any depth, including arrays', () => {
  const out = redactAudit(
    { a: { password: 'x', nested: [{ token: 't', keep: 1 }] }, payment_ref: 'UPI123', author_name: 'Doc' },
    'subscription'
  ) as { a: { password: string; nested: { token: string; keep: number }[] }; payment_ref: string; author_name: string };
  assert.equal(out.a.password, REDACTED);
  assert.equal(out.a.nested[0]?.token, REDACTED);
  assert.equal(out.a.nested[0]?.keep, 1);
  assert.equal(out.payment_ref, REDACTED);
  assert.equal(out.author_name, 'Doc'); // "author" must not look like "auth"
});

test('null, undefined and primitives pass through; input is not mutated', () => {
  assert.equal(redactAudit(null, 'lead'), null);
  assert.equal(redactAudit(undefined, 'lead'), undefined);
  assert.equal(redactAudit('x', 'lead'), 'x');
  const input = { patient_phone: '9876543210' };
  redactAudit(input, 'lead');
  assert.equal(input.patient_phone, '9876543210');
});

test('page_submission: visitor phone, email and name-like values inside free-form data are masked', () => {
  const out = redactAudit(
    {
      id: 'x',
      submitter_phone: '9876543210',
      handled_at: null,
      submission_data: { your_name: 'Rahim Uddin', contact_email: 'a@b.com', mobile: '9123456780', wrong_info: 'phone is wrong' },
    },
    'page_submission'
  ) as { submitter_phone: string; submission_data: Record<string, string> };
  assert.equal(out.submitter_phone, '••••••••10');
  assert.equal(out.submission_data.your_name, 'R•••');
  assert.equal(out.submission_data.contact_email, 'a•••@b.com');
  assert.equal(out.submission_data.mobile, '••••••••80');
  assert.equal(out.submission_data.wrong_info, 'phone is wrong'); // the report text itself stays readable
});
