import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasPixels } from '../src/render/canvas-size.ts';

test('a canvas has pixels to draw on only when both its width and its height are above zero', () => {
  assert.equal(hasPixels({ width: 640, height: 480 }), true);
  assert.equal(hasPixels({ width: 640, height: 0 }), false, 'a hidden or collapsed height');
  assert.equal(hasPixels({ width: 0, height: 480 }), false);
  assert.equal(hasPixels({ width: 0, height: 0 }), false);
});

test('a canvas narrower than a pixel is sized to 0 and so has none', () => {
  // renderer.ts sets canvas.width = Math.round(clientWidth * ratio): a 0.4px wide canvas is 0 wide.
  const sized = (client: number, ratio = 1) => ({ width: Math.round(client * ratio), height: Math.round(300 * ratio) });
  assert.equal(hasPixels(sized(0.4)), false);
  assert.equal(hasPixels(sized(0.4, 2)), true, 'on a double-density screen the same width is one pixel');
});
