import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Camera } from '../src/render/camera.ts';
import { HOVER, houseDepth, houseFaces, lift, seen, tint } from '../src/render/house.ts';

test('the floating house shows its near faces and bobs a little', () => {
  const faces = houseFaces();
  assert.ok(faces.length >= 3 && faces.length < 6, 'far faces are left out');
  for (const time of [0, 500, 1000, 1500]) assert.ok(lift(time) >= 0.123 - 1e-9 && lift(time) <= 0.277 + 1e-9);
  assert.ok(Math.abs(lift(0) - lift(1000 / HOVER.speed)) < 1e-9);
});

test('in stereo the roof of the floating house pops far less than its height', () => {
  const floor = 0.14;
  assert.ok(Math.abs(houseDepth(floor, floor) - 0.4 * floor) < 1e-9);
  const above = houseDepth(floor + 0.36, floor) - houseDepth(floor, floor);
  assert.ok(Math.abs(above - 0.4 * 0.3 * 0.36) < 1e-9);
  assert.equal(tint('#804020', 0.5), 'rgb(64,32,16)');
});

test('a standing thing looks the same wherever on the map it stands', () => {
  const camera = new Camera(0.5);
  camera.fit(326, 270, [[-4, -4], [4, 4]]);
  const shape = (x: number, y: number) => {
    const foot = camera.stand(x, y, 0.1, [0, 0, 0]), top = camera.stand(x, y, 0.1, [0.2, 0.1, 0.3]);
    return [top.x - foot.x, top.y - foot.y];
  };
  const near = shape(3, 3.5), far = shape(-3, -3.5);
  for (const i of [0, 1]) assert.ok(Math.abs(near[i]! - far[i]!) < 1e-9);
});

test('the size, travel and speed of the floating house are settings', () => {
  const tallest = (size: number) => Math.max(...houseFaces(size).flatMap((face) => face.points.map((p) => p[2])));
  assert.ok(Math.abs(tallest(1.4) - 2 * tallest(0.7)) < 1e-9);
  const hover = { ...HOVER, height: 1, travel: 0.5, speed: 1 };
  assert.ok(Math.abs(lift(250, hover) - 1.5) < 1e-9);
  assert.ok(Math.abs(lift(750, hover) - 0.5) < 1e-9);
});

test('the floating house is seen from about 27 degrees, as the boat is', () => {
  assert.deepEqual(seen([0.2, 0.4, 0]), [0.2, 0.2]);
  assert.deepEqual(seen([0, 0, 0.3]), [0, -0.3]);
});
