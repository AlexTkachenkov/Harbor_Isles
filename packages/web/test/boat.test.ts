import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RESOURCES } from '../../engine/src/index.ts';
import { FOAM, boatShadow, boatShapes } from '../src/render/boat.ts';

const VIEW: [number, number, number] = [0, 0.6, 0.8];
const drawn = (time: number, phase = 0) => JSON.stringify(boatShapes(time, '#3c7040', VIEW, phase));

test('the harbor boat bobs, and boats with another phase are out of step', () => {
  assert.equal(drawn(1), drawn(1));
  assert.notEqual(drawn(0), drawn(0.5));
  assert.notEqual(drawn(1), drawn(1, 2));
});

test('foam is painted before the boat, so it cannot show through', () => {
  const shapes = boatShapes(0.7, '#3c7040', VIEW);
  const foam = shapes.findIndex((s) => s.fill === '#cdeaf7');
  assert.equal(foam, 3, 'three waves, then the foam at the hull');
  assert.equal(FOAM, foam + 1);
  assert.ok(shapes.slice(foam + 1).every((s) => s.fill?.startsWith('rgb(')));
});

test('the waves stay just above the water, far below the deck of a pier (0.058), which is laid over them', () => {
  for (let time = 0; time < 4; time += 0.25)
    for (const { points } of boatShapes(time, '#3c7040', VIEW).slice(0, FOAM)) assert.ok(points.every(([, , up]) => up < 0.02));
});

test('nothing of the boat goes under the water', () => {
  for (let time = 0; time < 4; time += 0.25) {
    for (const { points } of boatShapes(time, '#3c7040', VIEW)) {
      for (const [x, y, up] of points) {
        assert.ok(Number.isFinite(x + y + up));
        assert.ok(up >= 0, `is at ${up}`);
      }
    }
  }
  assert.ok(boatShadow().points.every(([, , up]) => up === 0));
});

test('a boat shows the sides that face its camera', () => {
  assert.notEqual(drawn(1), JSON.stringify(boatShapes(1, '#3c7040', [0.6, 0, 0.8], 0)));
});

test('each resource puts its own load on the deck, painted after the sail and before the near rail', () => {
  const bare = boatShapes(1, '#3c7040', VIEW);
  const loads = RESOURCES.map((load) => {
    const shapes = boatShapes(1, '#3c7040', VIEW, 0, load), more = shapes.length - bare.length;
    assert.ok(more > 0, load);
    const first = shapes.findIndex((s, i) => JSON.stringify(s) !== JSON.stringify(bare[i]));
    assert.deepEqual([...shapes.slice(0, first), ...shapes.slice(first + more)], bare, `${load}: the boat itself stays the same`);
    return JSON.stringify(shapes.slice(first, first + more));
  });
  assert.equal(new Set(loads).size, RESOURCES.length);
});

test('a load bobs with its boat and stays on the deck, clear of the rail and the sail', () => {
  // Back from the board to the boat: along the hull, across it, and up (SIZE 0.4, TURN 0.8, SINK 0.13, deck at 0.325).
  const cos = Math.cos(0.8), sin = Math.sin(0.8);
  for (const load of RESOURCES) {
    const bare = boatShapes(0, '#3c7040', VIEW), shapes = boatShapes(0, '#3c7040', VIEW, 0, load);
    const first = shapes.findIndex((s, i) => JSON.stringify(s) !== JSON.stringify(bare[i]));
    for (const { points } of shapes.slice(first, first + shapes.length - bare.length)) for (const [x, y, up] of points) {
      const u = (x * cos + y * sin) / 0.4, v = Math.abs(y * cos - x * sin) / 0.4, z = up / 0.4 + 0.13 - 0.325;
      assert.ok(u > 0.25, `${load} is in the sail at ${u}`);
      // The rail runs from (0.2, 0.43) over (0.66, 0.3) to the bow at (0.92, 0).
      const rail = u < 0.66 ? 0.43 - ((u - 0.2) * 0.13) / 0.46 : ((0.92 - u) * 0.3) / 0.26;
      assert.ok(v < rail - 0.04, `${load} is in the rail at ${u}, ${v}`);
      assert.ok(z > -1e-9 && z < 0.4, `${load} is ${z} above the deck`);
    }
    assert.notEqual(JSON.stringify(shapes.slice(first, first + 1)), JSON.stringify(boatShapes(0.5, '#3c7040', VIEW, 0, load).slice(first, first + 1)));
  }
});
