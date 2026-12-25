import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOAM, MOST_RISE, WET, boatBody, boatRise, boatShadow, boatShapes } from '../src/render/boat.ts';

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

test('above the water the boat only rises and sinks, so that one picture of it will do', () => {
  const body = boatBody('#3c7040', VIEW);
  for (const [time, phase] of [[0.4, 0], [1.9, 1.7], [3.3, 5.1]] as const) {
    const whole = boatShapes(time, '#3c7040', VIEW, phase), rise = boatRise(time, phase);
    assert.ok(Math.abs(rise) <= MOST_RISE);
    assert.deepEqual(boatShapes(time, '#3c7040', VIEW, phase, true), whole.slice(0, WET));
    assert.equal(whole.length - WET, body.length);
    whole.slice(WET).forEach((shape, i) => {
      assert.equal(shape.fill, body[i]!.fill);
      shape.points.forEach(([x, y, up], j) => {
        const [bx, by, height] = body[i]!.points[j]!;
        assert.ok(Math.hypot(x - bx, y - by, up - height - rise) < 1e-9);
      });
    });
  }
});
