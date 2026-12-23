import assert from 'node:assert/strict';
import { test } from 'node:test';
import { logoSvg } from '../src/render/logo.ts';

test('the flat logo has no depth offsets, and the two stereo copies differ', () => {
  assert.equal(logoSvg('x'), logoSvg('x', 0));
  assert.notEqual(logoSvg('x', 1.4), logoSvg('x', -1.4));
  assert.ok(logoSvg('x', 1.4).includes(`translate(${9 * 1.4} 0)`));
});
