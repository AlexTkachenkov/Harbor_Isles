import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLOR_CHOICES, PLAYER_COLORS, setFirstColor } from '../src/theme.ts';

test('the picked colour goes to seat 0 and every seat stays different', () => {
  for (let choice = 0; choice < COLOR_CHOICES.length; choice++) {
    setFirstColor(choice);
    assert.equal(PLAYER_COLORS[0], COLOR_CHOICES[choice]);
    assert.deepEqual([...PLAYER_COLORS].sort(), [...COLOR_CHOICES].sort());
  }
  setFirstColor();
  assert.deepEqual(PLAYER_COLORS, COLOR_CHOICES);
});
