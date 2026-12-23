import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLOAT, WAVE, paving, waveHeight } from '../src/render/paving.ts';

test('a road is two rows of bricks along its edge, showing only the near sides', () => {
  const bricks = paving({ x: 0, y: 0 }, { x: 1, y: 0 });
  assert.equal(bricks.length, 9);
  for (const brick of bricks) {
    assert.ok(brick.centre[0] > 0.13 && brick.centre[0] < 0.87 && Math.abs(brick.centre[1]) < 0.115);
    assert.equal(brick.sides.length, 1);
  }
  const slanted = paving({ x: 0, y: 0 }, { x: 0.866, y: 0.5 });
  assert.ok(slanted.every((brick) => brick.sides.length === 2));
});

test('one wave runs through the map, with the direction, height, length and speed it is given', () => {
  const wave = { direction: 0, amplitude: 0.1, wavelength: 4, speed: 2 };
  assert.ok(Math.abs(waveHeight(0, 0, 0, wave) - FLOAT) < 1e-9);
  // A crest moves on by the speed each second, and repeats every wavelength.
  assert.ok(Math.abs(waveHeight(1, 0, 700, wave) - waveHeight(1 + 2 * 0.7, 0, 1400, wave)) < 1e-9);
  assert.ok(Math.abs(waveHeight(1, 0, 300, wave) - waveHeight(5, 0, 300, wave)) < 1e-9);
  assert.equal(waveHeight(1, 0, 0, wave), waveHeight(1, 9, 0, wave));
  for (let t = 0; t < 3000; t += 100) assert.ok(Math.abs(waveHeight(1, 2, t) - FLOAT) <= WAVE.amplitude + 1e-9);
});
