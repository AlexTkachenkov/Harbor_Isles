import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Camera } from '../src/render/camera.ts';
import { COIN, COIN_RADIUS, COIN_TOP, WOOD, coinDepth } from '../src/render/coin.ts';

test('the number token narrows and rises from its foot to its flat top', () => {
  COIN.slice(1).forEach((disc, i) => {
    assert.ok(disc.radius <= COIN[i]!.radius, 'never wider than the disc below');
    assert.ok(disc.height >= COIN[i]!.height, 'never lower than the disc below');
  });
  assert.equal(COIN[0]!.radius, COIN_RADIUS);
  assert.equal(COIN[0]!.height, 0);
});

test('its top is wide, low and the plain colour of the wood', () => {
  const top = COIN.at(-1)!;
  assert.equal(top.fill, WOOD);
  assert.equal(top.height, COIN_TOP);
  assert.ok(top.radius > 0.9 * COIN_RADIUS && COIN_TOP < 0.04);
});

test('the colours of its edge are valid and run from left to right', () => {
  for (const { fill } of COIN.slice(0, -1)) {
    assert.ok(typeof fill !== 'string');
    fill.forEach(([at, colour], i) => {
      assert.match(colour, /^#[0-9a-f]{6}$/);
      assert.ok(at >= 0 && at <= 1 && (i === 0 || at > fill[i - 1]![0]));
    });
  }
});

test('its edge is never brighter than its top', () => {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const top = channels(WOOD);
  for (const { fill } of COIN.slice(0, -1)) {
    assert.ok(typeof fill !== 'string');
    for (const [, colour] of fill) channels(colour).forEach((v, i) => assert.ok(v <= top[i]!, `${colour} on ${WOOD}`));
  }
});

test('in stereo its top, where the number lies, stands out from its foot, but by less than its height', () => {
  const [left, right] = [0.5, -0.5].map((eye) => {
    const camera = new Camera(eye);
    camera.fit(400, 300, [[-5, -5], [5, 5]]);
    return camera;
  });
  // How far apart the two copies show a point of the middle of the board, in board units of depth.
  const out = (up: number, z: number) => {
    const at = left!.project(0, 0, up, z);
    return (at.x - right!.project(0, 0, up, z).x) / at.scale;
  };
  const rise = out(COIN_TOP, coinDepth(COIN_TOP)) - out(0, coinDepth(0));
  assert.ok(rise > 0.25 * COIN_TOP && rise < COIN_TOP, `${rise}`);
});
