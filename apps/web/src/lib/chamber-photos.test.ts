import test from 'node:test';
import assert from 'node:assert/strict';
import { chamberPhotoUrl, toChamberPhotos } from './chamber-photos.ts';

test('accepts external https URLs and rejects unsafe/relative paths', () => {
  assert.equal(chamberPhotoUrl('https://images.unsplash.com/photo-1'), 'https://images.unsplash.com/photo-1');
  assert.equal(chamberPhotoUrl('http://insecure.example.com/a.jpg'), null);
  assert.equal(chamberPhotoUrl('../../x.webp'), null);
});

test('seed illustrations are served from the web app, other paths stay rejected', () => {
  assert.equal(chamberPhotoUrl('seed/chambers/dr-x-roy-ent-signboard.svg'), '/seed/chambers/dr-x-roy-ent-signboard.svg');
  assert.equal(chamberPhotoUrl('seed/other/x.svg'), null);
  assert.equal(chamberPhotoUrl('seed/chambers/../x.svg'), null);
});

test('photos come out signboard, entrance, inside; unknown kinds are dropped', () => {
  const out = toChamberPhotos([
    { id: '1', kind: 'inside', storage_path: 'https://images.unsplash.com/inside' },
    { id: '2', kind: 'signboard', storage_path: 'https://images.unsplash.com/signboard' },
    { id: '3', kind: 'lobby', storage_path: 'https://images.unsplash.com/lobby' },
    { id: '4', kind: 'entrance', storage_path: 'bad' },
    { id: '5', kind: 'entrance', storage_path: 'https://images.unsplash.com/entrance' },
  ]);
  assert.deepEqual(out.map((p) => p.kind), ['signboard', 'entrance', 'inside']);
  assert.deepEqual(toChamberPhotos(null), []);
});
