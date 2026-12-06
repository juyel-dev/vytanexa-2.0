import test from 'node:test';
import assert from 'node:assert/strict';
import { chamberPhotoUrl, toChamberPhotos } from './chamber-photos.ts';

const A = '00000000-0000-4000-8000-0000000000c3';
const B = '00000000-0000-4000-8000-0000000000d3';
const path = (id: string) => `${A}/${B}/00000000-0000-4000-8000-0000000000${id}.webp`;
const base = 'https://proj.supabase.co';

test('builds the public bucket URL and rejects unexpected paths', () => {
  assert.equal(chamberPhotoUrl(path('e1'), base), `${base}/storage/v1/object/public/chamber-photos/${path('e1')}`);
  assert.equal(chamberPhotoUrl(path('e1'), `${base}/`), `${base}/storage/v1/object/public/chamber-photos/${path('e1')}`);
  assert.equal(chamberPhotoUrl('../../x.webp', base), null);
  assert.equal(chamberPhotoUrl(path('e1'), ''), null);
});

test('seed illustrations are served from the web app, other paths stay rejected', () => {
  assert.equal(chamberPhotoUrl('seed/chambers/dr-x-roy-ent-signboard.svg', base), '/seed/chambers/dr-x-roy-ent-signboard.svg');
  assert.equal(chamberPhotoUrl('seed/chambers/dr-x-roy-ent-signboard.svg', ''), '/seed/chambers/dr-x-roy-ent-signboard.svg');
  assert.equal(chamberPhotoUrl('seed/other/x.svg', base), null);
  assert.equal(chamberPhotoUrl('seed/chambers/../x.svg', base), null);
});

test('photos come out signboard, entrance, inside; unknown kinds are dropped', () => {
  const out = toChamberPhotos(
    [
      { id: '1', kind: 'inside', storage_path: path('e1') },
      { id: '2', kind: 'signboard', storage_path: path('e2') },
      { id: '3', kind: 'lobby', storage_path: path('e3') },
      { id: '4', kind: 'entrance', storage_path: 'bad' },
      { id: '5', kind: 'entrance', storage_path: path('e5') },
    ],
    base
  );
  assert.deepEqual(out.map((p) => p.kind), ['signboard', 'entrance', 'inside']);
  assert.deepEqual(toChamberPhotos(null, base), []);
});
