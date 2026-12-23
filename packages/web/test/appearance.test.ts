import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appearance, isDark, onAppearance, setAppearance, type Appearance } from '../src/appearance.ts';
import en from '../src/i18n/en.json' with { type: 'json' };

test('the look follows the device until the player chooses', () => {
  assert.equal(appearance(), 'auto');
  assert.equal(isDark(), false); // no device preference to follow here
});

test('a choice of dark or light wins, and anything unknown is auto', () => {
  setAppearance('dark');
  assert.equal(isDark(), true);
  setAppearance('light');
  assert.equal(isDark(), false);
  setAppearance('dark');
  setAppearance('purple' as Appearance);
  assert.equal(appearance(), 'auto');
});

test('listeners hear about a change', () => {
  let heard = 0;
  onAppearance(() => heard++);
  setAppearance('dark');
  setAppearance('auto');
  assert.equal(heard, 2);
});

test('the settings have words for the three choices', () => {
  for (const key of ['settings.appearance', 'settings.auto', 'settings.light', 'settings.dark']) assert.ok((en as Record<string, string>)[key], key);
});
