import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TILT } from '../src/render/camera.ts';
import { sheepFaces, sheepShapes, viewed } from '../src/render/sheep.ts';

test('a sheep is seen from the board camera: ground squashed by cos, height by sin of its tilt', () => {
  const [, down] = viewed([0, 1, 0]), [, up] = viewed([0, 0, 1]);
  assert.ok(Math.abs(down - Math.cos(TILT)) < 1e-9);
  assert.ok(Math.abs(up + Math.sin(TILT)) < 1e-9);
});

test('a sheep is a shadow and the faces that show, all finite, nothing under the ground', () => {
  const shapes = sheepShapes(1, 0.6);
  assert.equal(shapes[0]!.fill, 'rgba(0,0,0,.2)');
  assert.ok(shapes.length > 15 && shapes.length < 60, `${shapes.length} shapes`);
  for (const { points } of shapes) {
    assert.ok(points.length >= 3);
    for (const p of points) { assert.ok(p.every(Number.isFinite)); assert.ok(p[2] >= 0, 'stereo depth never negative'); }
  }
});

test('far faces are left out: nine blocks show at most three faces each', () => {
  const faces = sheepFaces(1, 0.6);
  assert.ok(faces.length > 9, 'every block shows its top at least');
  assert.ok(faces.length <= 3 * 9 + 2 * 4, 'at most three faces of each of the nine blocks, and two of each of the four knees');
});

test('size scales a sheep, and turning it moves it about the vertical only', () => {
  const tallest = (size: number, turn = 0.6) => Math.max(...sheepFaces(size, turn).flatMap((f) => f.points.map((p) => p[2])));
  assert.ok(Math.abs(tallest(1.4) - 1.4 * tallest(1)) < 1e-9);
  assert.ok(Math.abs(tallest(1, 0.6) - tallest(1, -2)) < 1e-9, 'turning leaves its height alone');
  const top = Math.max(...sheepFaces(1, 0.6, 0).flatMap((f) => f.points.map((p) => p[2])));
  assert.ok(Math.abs(top - 0.233) < 1e-9, 'the body is the highest part, 0.233 up');
});

test('a grazing sheep lowers its head and nothing else', () => {
  const top = (nod: number) => Math.max(...sheepFaces(1, 0.6, nod).flatMap((f) => f.points.map((p) => p[2])));
  assert.ok(Math.abs(top(0) - top(0.08)) < 1e-9, 'the highest point is the body, so a nod does not change it');
  assert.notEqual(JSON.stringify(sheepFaces(1, 0.6, 0)), JSON.stringify(sheepFaces(1, 0.6, 0.08)));
});

test('the same sheep is not built twice', () => {
  assert.equal(sheepShapes(0.8, 1.4), sheepShapes(0.8, 1.4));
});
