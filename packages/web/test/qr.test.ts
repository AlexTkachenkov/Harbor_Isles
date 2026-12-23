import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { qr, qrSvg } from '../src/stereo/qr.ts';

const LINK = 'https://alextkachenkov.github.io/Harbor_Isles/stereo/#V5TAXV';
const hash = (grid: boolean[][]) => createHash('sha256').update(grid.map((r) => r.map(Number).join('')).join('\n')).digest('hex').slice(0, 16);

test('a join link gives the same squares a reference encoder does', () => {
  // Checked square for square against reportlab's QR encoder (version 4, level M, mask 2).
  const grid = qr(LINK, 2);
  assert.equal(grid.length, 33);
  assert.equal(hash(grid), '8c35f9175687198c');
});

test('the size grows with the text, and too much is refused', () => {
  assert.equal(qr('A').length, 21);
  assert.equal(qr('y'.repeat(213)).length, 57);
  assert.throws(() => qr('y'.repeat(214)), /too long/);
});

test('the picture keeps a quiet margin and its own colours', () => {
  const svg = qrSvg(LINK, 'Join');
  assert.match(svg, /viewBox="0 0 41 41"/);
  assert.match(svg, /fill="#fff"/);
});
