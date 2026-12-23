import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOUSE, houseDepth, lift, tint } from '../src/render/house.ts';

test('the floating house shows its near faces and bobs a little', () => {
  assert.ok(HOUSE.length >= 3 && HOUSE.length < 6, 'far faces are left out');
  for (const time of [0, 500, 1000, 1500]) assert.ok(lift(time) >= 0.09 - 1e-9 && lift(time) <= 0.19 + 1e-9);
  assert.ok(Math.abs(lift(0) - lift(2000)) < 1e-9);
});

test('in stereo the roof of the floating house pops far less than its height', () => {
  const floor = 0.14;
  assert.ok(Math.abs(houseDepth(floor, floor) - 0.4 * floor) < 1e-9);
  const above = houseDepth(floor + 0.36, floor) - houseDepth(floor, floor);
  assert.ok(Math.abs(above - 0.4 * 0.3 * 0.36) < 1e-9);
  assert.equal(tint('#804020', 0.5), 'rgb(64,32,16)');
});
