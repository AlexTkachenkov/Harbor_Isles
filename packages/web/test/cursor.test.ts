import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cursor, setCursor, startCursor, type Cursor } from '../src/cursor.ts';
import en from '../src/i18n/en.json' with { type: 'json' };

test('the pointer starts as a dot and can be switched to the mouse arrow and back', () => {
  assert.equal(cursor(), 'dot');
  setCursor('mouse');
  assert.equal(cursor(), 'mouse');
  setCursor('dot');
  assert.equal(cursor(), 'dot');
});

test('anything unknown is the dot', () => {
  setCursor('mouse');
  setCursor('banana' as Cursor);
  assert.equal(cursor(), 'dot');
});

test('the settings have words for both choices', () => {
  for (const key of ['settings.pointer', 'settings.dot', 'settings.mouse']) assert.ok((en as Record<string, string>)[key], key);
});

test('the regular page keeps the real mouse to begin with, and can choose the dot', () => {
  startCursor('flat');
  assert.equal(cursor(), 'mouse');
  setCursor('dot');
  assert.equal(cursor(), 'dot');
  setCursor('mouse');
});
