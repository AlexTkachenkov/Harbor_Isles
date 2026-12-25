import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLOAT, WAVE, WIDE, type Built, causeway, roadShadow, waveHeight } from '../src/render/paving.ts';

const RED = '#d1495b';
const a = { x: 0, y: 0 }, b = { x: 1, y: 0 };

test('a road is a narrow causeway along its edge, with stones of uneven height', () => {
  const pieces = causeway(a, b, RED);
  for (const piece of pieces) {
    assert.ok(piece.centre[0] > 0 && piece.centre[0] < 1 && Math.abs(piece.centre[1]) < WIDE);
    assert.ok(piece.sides.length >= 1);
  }
  const heights = new Set(pieces.map((piece) => piece.high[0]![2]));
  assert.ok(heights.size > 10);
  assert.deepEqual(causeway(a, b, RED), pieces);
});

test('a road stops short of a building at either end', () => {
  const span = (built: [Built, Built]) => {
    const xs = roadShadow(a, b, built).map(([x]) => x);
    return [Math.min(...xs), Math.max(...xs)] as const;
  };
  const [from, to] = span([false, false]);
  assert.ok(from < 0.06 && to > 0.94);
  for (const type of ['settlement', 'city'] as const) {
    assert.ok(span([type, false])[0] > from + 0.05);
    assert.ok(span([false, type])[1] < to - 0.05);
    const [start, end] = span([type, type]);
    assert.ok(end - start > 0.2);
  }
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
