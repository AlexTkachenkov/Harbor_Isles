import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Stage } from '../src/effects.ts';
import { Camera } from '../src/render/camera.ts';
import { DESIGNS, flatX, height } from '../src/stereo/designs.ts';
import { seeded, twin } from '../src/stereo/pair.ts';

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

test('button shapes meet the board at their edges and warp without folding over', () => {
  for (const design of DESIGNS) {
    for (const [u, v] of [[0, 0.5], [1, 0.5]] as const) assert.equal(Math.abs(height(design, u, v)), 0);
    for (const shift of [5, -5]) {
      let previous = -Infinity;
      for (let x = 0; x <= 60; x++) {
        const from = flatX(design, x, 0.5, 60, shift);
        assert.ok(from > previous, `${design} folds over at ${x}`);
        assert.ok(Math.abs(from + shift * height(design, Math.min(1, Math.max(0, from / 60)), 0.5) - x) < 0.05);
        previous = from;
      }
    }
  }
  assert.ok(height('rounded', 0.5, 0.5) > height('rounded', 0.2, 0.5));
  assert.equal(height('trapezoid', 0.3, 0.5), height('trapezoid', 0.7, 0.5));
  assert.ok(height('dish', 0.5, 0.5) < 0);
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
