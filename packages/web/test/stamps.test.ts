import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pixels, steps } from '../src/render/stamps.ts';

test('a picture covers whole pixels of the board and only the part that can be seen', () => {
  const box = { left: 10.2, top: 5.6, right: 20.1, bottom: 9.1 };
  assert.deepEqual(pixels(box, 2, 400, 300), { left: 20, top: 11, width: 21, height: 8 });
  assert.deepEqual(pixels({ left: -50, top: -50, right: 500, bottom: 500 }, 1, 400, 300), { left: 0, top: 0, width: 400, height: 300 });
  assert.equal(pixels({ left: 410, top: 0, right: 450, bottom: 50 }, 1, 400, 300).width, 0);
  // What moves up and down keeps the rows just outside, as they can come into sight.
  assert.deepEqual(pixels({ left: 0, top: -50, right: 10, bottom: 500 }, 1, 400, 300, 4), { left: 0, top: -4, width: 10, height: 308 });
});

test('a move is split into whole pixels and a part, both ways, and is never off by more than half a part', () => {
  assert.deepEqual(steps(1.5, 4), { whole: 1, part: 2 });
  assert.deepEqual(steps(-0.25, 4), { whole: -1, part: 3 });
  assert.deepEqual(steps(0.9, 4), { whole: 1, part: 0 });
  for (const parts of [1, 4]) for (let down = -3; down < 3; down += 0.07) {
    const { whole, part } = steps(down, parts);
    assert.ok(Number.isInteger(whole) && Number.isInteger(part) && part >= 0 && part < parts);
    assert.ok(Math.abs(whole + part / parts - down) <= 0.5 / parts + 1e-9);
  }
});
