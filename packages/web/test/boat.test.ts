import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boatShadow, boatShapes } from '../src/render/boat.ts';

const drawn = (time: number, phase = 0) => JSON.stringify(boatShapes(time, '#3c7040', phase));

test('the harbor boat bobs, and boats with another phase are out of step', () => {
  assert.equal(drawn(1), drawn(1));
  assert.notEqual(drawn(0), drawn(0.5));
  assert.notEqual(drawn(1), drawn(1, 2));
});

test('foam is painted before the boat, so it cannot show through', () => {
  const shapes = boatShapes(0.7, '#3c7040');
  const foam = shapes.findIndex((s) => s.fill === '#cdeaf7');
  assert.equal(foam, 3, 'three waves, then the foam at the hull');
  assert.ok(shapes.slice(foam + 1).every((s) => s.fill?.startsWith('rgb(')));
});

test('nothing of the boat goes under the water, and tall parts pop out only a little', () => {
  for (let time = 0; time < 4; time += 0.25) {
    for (const { points } of boatShapes(time, '#3c7040')) {
      for (const [x, y, z] of points) {
        assert.ok(Number.isFinite(x + y + z));
        assert.ok(z >= 0 && z < 0.12, `stands out ${z}`);
      }
    }
  }
  assert.ok(boatShadow().points.every(([, , z]) => z === 0));
});
