import test from 'node:test';
import assert from 'node:assert/strict';
import { publicDisplayName } from './public-name.ts';

test('full name becomes first name plus last initial', () => {
  assert.equal(publicDisplayName('Juyel Hossain'), 'Juyel H.');
  assert.equal(publicDisplayName('  Anita   Devi  Roy '), 'Anita R.');
});

test('works for Bengali and Hindi names', () => {
  assert.equal(publicDisplayName('জুয়েল হোসেন'), 'জুয়েল হ.');
  assert.equal(publicDisplayName('अनिता शर्मा'), 'अनिता श.');
});

test('single names stay as they are', () => {
  assert.equal(publicDisplayName('Rahim'), 'Rahim');
});

test('an email never leaks: only a cleaned local part is used', () => {
  assert.equal(publicDisplayName('juyel.hossain99@gmail.com'), 'juyel h.');
  assert.ok(!publicDisplayName('someone@example.com').includes('@'));
});

test('first usable candidate wins; empty and junk are skipped', () => {
  assert.equal(publicDisplayName(null, '', '   ', '🙂', 'Mita Nag'), 'Mita N.');
  assert.equal(publicDisplayName(null, undefined), '');
  assert.equal(publicDisplayName('123', '@@@'), '');
});

test('emoji and control characters are stripped, long first names are capped', () => {
  assert.equal(publicDisplayName('Mita 🌸 Nag'), 'Mita N.');
  assert.ok(publicDisplayName('A'.repeat(200)).length <= 24);
});
