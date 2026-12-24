import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Terrain } from '../../engine/src/index.ts';
import { EYE } from '../src/render/camera.ts';
import { mill, sails } from '../src/render/tiles/field.ts';
import { tile } from '../src/render/tiles/index.ts';
import { TILE, inTile, showing } from '../src/render/tiles/scene.ts';

const LANDS: Terrain[] = ['forest', 'pasture', 'field', 'claypit', 'mountain', 'wasteland'];
/** The number token is 0.31 in radius (renderer.ts) and painted last, so low boughs may reach a little under its rim. */
const TOKEN = 0.24;

test('every land has a tile, modelled in finite points with a real colour on each face', () => {
  for (const land of LANDS) {
    const { layers, floor, top } = tile(land);
    assert.ok(layers.flat().length > 50, land);
    for (const colour of [...floor, ...layers.flat().map((f) => f.fill)]) assert.match(colour, /^(#[0-9a-f]{6}|rgb\(\d+,\d+,\d+\))$/, land);
    for (const f of layers.flat()) for (const p of [...f.points, f.normal, f.middle]) assert.ok(p.every(Number.isFinite), land);
    assert.ok(top > 0 && top < 1, `${land} is ${top} high`);
    assert.equal(tile(land), tile(land), 'it is modelled once');
  }
});

test('nothing stands where the number token lies', () => {
  // The desert never gets a number, so it may be built on in the middle.
  for (const land of LANDS.filter((l) => l !== 'wasteland')) {
    const { layers, rest } = tile(land);
    for (const f of layers.flat()) for (const [x, y, up] of f.points) {
      if (Math.hypot(x, y) < TOKEN) assert.ok(up <= rest + 0.01, `${land}: something ${up} high at ${x}, ${y}`);
    }
  }
});

test('the tiles stay on their own ground, apart from tips of leaves and roofs', () => {
  for (const land of LANDS) for (const f of tile(land).layers.flat()) {
    assert.ok(inTile(f.middle[0] / TILE, f.middle[1] / TILE, -0.09), `${land}: a face at ${f.middle}`);
  }
});

test('only faces turned to the eye show, the farthest first', () => {
  const eye = [...EYE] as [number, number, number];
  const all = tile('claypit').layers.at(-1)!, shown = showing(all, eye);
  assert.ok(shown.length > 0 && shown.length < all.length);
  const near = shown.map((f) => f.bias - Math.hypot(...f.middle.map((v, i) => eye[i]! - v)));
  for (let i = 1; i < near.length; i++) assert.ok(near[i]! >= near[i - 1]!);
});

test('the sails turn about their hub and face the viewer', () => {
  const [a, b] = [sails(0), sails(1)];
  assert.equal(a.length, 8);
  assert.notDeepEqual(a[0]!.points, b[0]!.points);
  assert.equal(showing(b, [...EYE] as [number, number, number]).length, 8);
});

test('the windmill is kept out of the picture of its tile, so that it can be painted over a road behind it', () => {
  assert.ok(showing(mill, [...EYE] as [number, number, number]).length > 10);
  const tallest = Math.max(...mill.flatMap((f) => f.points.map((p) => p[2])));
  assert.ok(tile('field').top < tallest);
  // It stands on the back left of the tile, clear of the edges.
  for (const f of mill) assert.ok(inTile(f.middle[0] / TILE, f.middle[1] / TILE, 0) && f.middle[1] < 0);
});
