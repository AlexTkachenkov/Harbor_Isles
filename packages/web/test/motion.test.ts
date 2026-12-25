import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(globalThis, {
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  document: { documentElement: { classList: { toggle() {} } } },
});
const { played } = await import('../src/motion.ts');

test('a movement goes from start to end, and waits at its start while the picture\'s clock is behind', () => {
  assert.equal(played(1000, 1000, 500), 0);
  assert.equal(played(1250, 1000, 500), 0.5);
  assert.equal(played(9000, 1000, 500), 1);
  assert.equal(played(100, 1000, 500), 0);
});
