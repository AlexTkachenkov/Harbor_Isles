import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bringGame, broughtGame, regularPage } from '../src/switch.ts';

function tab() {
  const data = new Map<string, string>();
  return () => ({
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
}

test('the regular page is one folder up, without the stereo address\'s own code', () => {
  assert.equal(regularPage('https://example.com/Game/stereo/?join=ABC234#XYZ'), 'https://example.com/Game/');
  assert.equal(regularPage('https://example.com/stereo/index.html'), 'https://example.com/');
  assert.equal(regularPage('file:///games/dist/stereo/index.html'), 'file:///games/dist/index.html');
});

test('a game brought along is opened once, so a later reload shows the menu', () => {
  const mine = tab();
  assert.equal(broughtGame(mine), false);
  bringGame(mine);
  assert.equal(broughtGame(tab()), false, 'another tab');
  assert.equal(broughtGame(mine), true);
  assert.equal(broughtGame(mine), false);
});

test('a browser that refuses storage still switches', () => {
  const refuse = () => { throw new Error('refused'); };
  bringGame(refuse);
  assert.equal(broughtGame(refuse), false);
});
