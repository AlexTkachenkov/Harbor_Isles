import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Stage } from '../src/effects.ts';
import { Camera } from '../src/render/camera.ts';
import { seeded, twin } from '../src/stereo/pair.ts';
import { EDGE, flatX, rounded } from '../src/stereo/rounded.ts';

const fitted = (eye: number) => {
  const camera = new Camera(eye);
  camera.fit(400, 300, [[-5, -5], [5, 5]]);
  return camera;
};

test('stereo moves things sideways only, more for nearer ones, and opposite in the two copies', () => {
  const flat = fitted(0), left = fitted(0.5), right = fitted(-0.5);
  assert.deepEqual(flat.project(1, 2, 0, 0.3), flat.project(1, 2));
  const apart = (h: number, z: number, y = 0) => left.project(1, y, h, z).x - right.project(1, y, h, z).x;
  assert.equal(apart(0, 0), 0);
  assert.ok(apart(0, 0.3) > apart(0, 0.1), 'a higher layer stands out further');
  assert.ok(apart(1, 0) > 0, 'a lifted piece stands out');
  assert.ok(apart(0, 0, 3) > 0 && apart(0, 0, -3) < 0, 'the near side of the table is nearer than the far side');
  assert.equal(left.project(1, 2, 0, 0.3).y, right.project(1, 2, 0, 0.3).y);
});

test('the pointer finds the same spot of the board in the other copy', () => {
  const left = fitted(0.5), right = fitted(-0.5);
  const a = left.project(1, 2, 0, 0.2), b = right.project(1, 2, 0, 0.2);
  assert.ok(Math.abs(left.apart(a.y, 0.2) - (b.x - a.x)) < 1e-9);
  assert.ok(Math.abs(right.apart(b.y, 0.2) - (a.x - b.x)) < 1e-9);
});

test('zoom enlarges the board about its middle, stops at its edges and leaves depth alone', () => {
  const flat = fitted(0);
  const before = flat.project(1, 2);
  flat.look(2, 0, 0);
  const after = flat.project(1, 2);
  assert.ok(Math.abs(after.x - 200 - 2 * (before.x - 200)) < 1e-9);
  assert.ok(Math.abs(after.y - 150 - 2 * (before.y - 150)) < 1e-9);
  const far = flat.look(2, 1e6, -1e6);
  assert.ok(far.x > 0 && far.x < 400 && far.y < 0 && far.y > -300);
  assert.deepEqual(flat.look(1, 50, 50), { x: 0, y: 0 });
  assert.deepEqual(flat.project(1, 2), before);

  const left = fitted(0.5), right = fitted(-0.5);
  const apart = () => left.project(1, 0, 0, 0.3).x - right.project(1, 0, 0, 0.3).x;
  const plain = apart(), size = left.project(1, 0).scale;
  left.look(3, 0, 0);
  right.look(3, 0, 0);
  assert.ok(left.project(1, 0).scale > 2.5 * size);
  assert.ok(Math.abs(apart() - plain) < 1e-9, 'three times the size, the same depth');
  // Dragged, the screen plane follows the middle of the window.
  left.look(3, 40, 30);
  right.look(3, 40, 30);
  const a = left.project(1, 2, 0, 0.2), b = right.project(1, 2, 0, 0.2);
  assert.ok(Math.abs(left.apart(a.y, 0.2) - (b.x - a.x)) < 1e-9);
});

test('the rounded button is flat on top, curves near its edges and warps without folding over', () => {
  for (const [width, height] of [[56, 26], [115, 26]] as const) {
    const rise = rounded(width, height, EDGE);
    for (const u of [0, 1]) assert.equal(rise(u, 0.5), 0);
    for (const v of [0, 1]) assert.equal(rise(0.5, v), 0);
    for (const x of [EDGE, width / 2, width - EDGE]) assert.equal(rise(x / width, 0.5), 1);
    assert.ok(rise(EDGE / 2 / width, 0.5) < 1);
    for (const shift of [4.5, -4.5]) {
      let previous = -Infinity;
      for (let x = 0; x <= width; x++) {
        const from = flatX(rise, x, 0.5, width, shift);
        assert.ok(from > previous, `folds over at ${x}`);
        assert.ok(Math.abs(from + shift * rise(Math.min(1, Math.max(0, from / width)), 0.5) - x) < 0.1);
        previous = from;
      }
    }
  }
});

test('the two copies get the same effects and the same random numbers', () => {
  const a = seeded(7), b = seeded(7);
  const first = [a(), a(), a()];
  assert.deepEqual(first, [b(), b(), b()]);
  assert.ok(first.every((n) => n >= 0 && n < 1));
  const heard: string[] = [];
  const stage = (id: string) => ({ toast: (text: string) => heard.push(id + text), name: () => id }) as unknown as Stage;
  const both = twin([stage('L'), stage('R')]);
  both.toast('!');
  assert.deepEqual(heard, ['L!', 'R!']);
  assert.equal(both.name(0), 'L');
});
