import assert from 'node:assert/strict';
import { test } from 'node:test';
import { illustrated, showVisuals, toggleVisuals, visuals, type Visuals } from '../src/visuals.ts';

test('the look starts illustrated and toggles both ways', () => {
  assert.equal(visuals(), 'illustrated');
  toggleVisuals();
  assert.equal(illustrated(), false);
  toggleVisuals();
  assert.equal(illustrated(), true);
});

test('a second phone takes the look it is sent, and the default for anything unknown', () => {
  showVisuals('simple');
  assert.equal(visuals(), 'simple');
  showVisuals(undefined as unknown as Visuals);
  assert.equal(visuals(), 'illustrated');
});
