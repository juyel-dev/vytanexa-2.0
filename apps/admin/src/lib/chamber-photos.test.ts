import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChamberPhotoPath,
  chamberPhotoProblem,
  CHAMBER_PHOTO_MAX_BYTES,
  isChamberPhotoKind,
  isSeedPhotoPath,
  isUuid,
  seedPhotoUrl,
  looksLikeWebp,
} from './chamber-photos.ts';

const webpHead = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 0]);
const pngHead = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0]);

test('looksLikeWebp checks the RIFF/WEBP signature, not the file name', () => {
  assert.equal(looksLikeWebp(webpHead), true);
  assert.equal(looksLikeWebp(pngHead), false);
  assert.equal(looksLikeWebp(new Uint8Array([0x52, 0x49])), false);
});

test('kinds are limited to the three allowed values', () => {
  for (const k of ['signboard', 'entrance', 'inside']) assert.equal(isChamberPhotoKind(k), true);
  for (const k of ['lobby', '', null, undefined, 3]) assert.equal(isChamberPhotoKind(k), false);
});

test('chamberPhotoProblem accepts a small WebP and rejects everything else', () => {
  assert.equal(chamberPhotoProblem({ kind: 'entrance', size: 120_000, head: webpHead }), null);
  assert.ok(chamberPhotoProblem({ kind: 'lobby', size: 1000, head: webpHead }));
  assert.ok(chamberPhotoProblem({ kind: 'inside', size: 0, head: webpHead }));
  assert.ok(chamberPhotoProblem({ kind: 'inside', size: CHAMBER_PHOTO_MAX_BYTES + 1, head: webpHead }));
  assert.equal(chamberPhotoProblem({ kind: 'inside', size: CHAMBER_PHOTO_MAX_BYTES, head: webpHead }), null);
  assert.ok(chamberPhotoProblem({ kind: 'inside', size: 1000, head: pngHead }));
});

test('storage path has the doctor/chamber/photo.webp shape and uuids are validated', () => {
  const a = '00000000-0000-4000-8000-0000000000c3';
  const b = '00000000-0000-4000-8000-0000000000d3';
  const c = '00000000-0000-4000-8000-0000000000e1';
  assert.equal(buildChamberPhotoPath(a, b, c), `${a}/${b}/${c}.webp`);
  assert.match(buildChamberPhotoPath(a, b, c), /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/);
  assert.equal(isUuid(a), true);
  assert.equal(isUuid('../etc/passwd'), false);
  assert.equal(isUuid(undefined), false);
});

test('seed illustration paths are recognised and mapped to the web app', () => {
  assert.equal(isSeedPhotoPath('seed/chambers/dr-a-roy-ent-inside.svg'), true);
  assert.equal(isSeedPhotoPath('seed/chambers/../x.svg'), false);
  assert.equal(isSeedPhotoPath(`${'0'.repeat(8)}-0000-4000-8000-000000000000/x.webp`), false);
  assert.equal(seedPhotoUrl('seed/chambers/a.svg', 'https://web.example/'), 'https://web.example/seed/chambers/a.svg');
});
