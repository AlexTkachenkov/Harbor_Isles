import assert from 'node:assert/strict';
import { test } from 'node:test';

const data = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) },
});
const { display, setDisplay, showDisplay } = await import('../src/display.ts');

test('the display starts regular, and only the player\'s own choice is kept', () => {
  assert.equal(display(), 'flat');
  showDisplay('stereo');
  assert.equal(display(), 'stereo');
  assert.equal(data.size, 0, 'a second phone shows stereo without choosing it');
  setDisplay('stereo');
  assert.equal(data.get('harbor-isles.display'), 'stereo');
  setDisplay('flat');
  assert.equal(display(), 'flat');
});
