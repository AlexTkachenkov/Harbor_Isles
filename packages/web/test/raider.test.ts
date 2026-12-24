import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EYE } from '../src/render/camera.ts';
import { STAND, raiderShadow, raiderShapes } from '../src/render/raider.ts';
import { inTile, type Vec } from '../src/render/tiles/scene.ts';

const from = (x: number, y: number): Vec => [EYE[0] - x, EYE[1] - y, EYE[2]];

test('the raider stands on the ground, a little lower than its old picture', () => {
  const heights = raiderShapes(from(0, 0)).flatMap(({ points }) => points.map((p) => p[2]));
  assert.ok(Math.abs(Math.min(...heights)) < 1e-9);
  assert.ok(Math.max(...heights) > 0.6 && Math.max(...heights) <= 0.7);
  assert.ok(raiderShadow().every(({ points }) => points.every((p) => p[2] === 0)));
});

test('its face shows from every tile, painted last, and far faces are left out', () => {
  for (const [x, y] of [[0, 0], [-1.73, -3], [1.73, -3], [-3.46, 0], [3.46, 0], [-1.73, 3], [1.73, 3]] as const) {
    const shapes = raiderShapes(from(x + STAND[0], y + STAND[1]));
    const [left, right] = shapes.slice(-2);
    assert.equal(left!.points.length, 7);
    assert.equal(right!.points.length, 7);
    assert.ok(shapes.length > 30 && shapes.length < 80, String(shapes.length));
  }
});

test('it stands inside its tile', () => {
  for (const { points } of [...raiderShapes(from(0, 0)), ...raiderShadow()])
    for (const [x, y] of points) assert.ok(inTile(x + STAND[0], y + STAND[1], 0.05));
});
