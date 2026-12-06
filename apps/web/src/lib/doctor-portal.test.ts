import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlausibleToken, portalErrorKey, profileCompleteness, readInviteToken } from './doctor-portal.ts';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';

test('readInviteToken accepts a well-formed fragment only', () => {
  assert.equal(readInviteToken(`#token=${TOKEN}`), TOKEN);
  assert.equal(readInviteToken(`token=${TOKEN}`), TOKEN);
  assert.equal(readInviteToken('#token=short'), null);
  assert.equal(readInviteToken(`#other=${TOKEN}`), null);
  assert.equal(readInviteToken(`#token=${TOKEN}<script>`), null);
  assert.equal(readInviteToken(''), null);
});

test('isPlausibleToken guards stored values', () => {
  assert.equal(isPlausibleToken(TOKEN), true);
  assert.equal(isPlausibleToken(null), false);
  assert.equal(isPlausibleToken('x'), false);
});

test('portalErrorKey maps database messages', () => {
  assert.equal(portalErrorKey('invite_invalid'), 'inviteInvalid');
  assert.equal(portalErrorKey('doctor_already_claimed'), 'doctorAlreadyClaimed');
  assert.equal(portalErrorKey('claim_already_pending'), 'claimAlreadyPending');
  assert.equal(portalErrorKey('boom'), 'generic');
  assert.equal(portalErrorKey(undefined), 'generic');
});

test('profileCompleteness counts the seven items', () => {
  const empty = profileCompleteness({
    photo_url: null,
    bio_translations: {},
    degree: [],
    expertise_tags: [],
    languages: [],
    experience_years: 0,
    chamber_count: 0,
  });
  assert.equal(empty.percent, 0);
  assert.equal(empty.missing.length, 7);

  const full = profileCompleteness({
    photo_url: 'https://x/y.jpg',
    bio_translations: { en: 'Hello' },
    degree: ['MBBS'],
    expertise_tags: ['Diabetes'],
    languages: ['English'],
    experience_years: 5,
    chamber_count: 1,
  });
  assert.equal(full.percent, 100);
  assert.deepEqual(full.missing, []);

  const part = profileCompleteness({
    photo_url: 'https://x/y.jpg',
    bio_translations: { en: '  ' },
    degree: ['MBBS'],
    expertise_tags: [],
    languages: ['English'],
    experience_years: 3,
    chamber_count: 0,
  });
  assert.deepEqual(part.missing, ['bio', 'expertise', 'chamber']);
  assert.equal(part.percent, 57);
});
