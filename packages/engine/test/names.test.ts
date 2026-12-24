import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAME_LENGTH, cleanName, shownNames } from '../src/index.ts';

test('ordinary names in any script stay as they are', () => {
  for (const name of ['Ann', 'O\'Neil & "co"', 'בן', 'אלכס טקצ\'נק', 'שָׁלוֹם', 'محمد', 'José', 'Zoë 2', '李雷', 'अमित', '😀', '👩‍🚀 Eve', '👨‍👩‍👧', '❤️', '👍🏽', '🏳️‍🌈', '1️⃣', '🇮🇱'])
    assert.equal(cleanName(name), name.normalize('NFC'));
});

test('characters nobody can see, or that turn text around, are removed', () => {
  const bad = ['\0', '\x07', '\x1B', '\x7F', '\x9F', '\u00AD', '\u034F', '\u061C', '\u115F', '\u200B', '\u200C', '\u200D', '\u200E', '\u200F',
    '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2060', '\u2066', '\u2067', '\u2068', '\u2069', '\u2800', '\u3164', '\uE000', '\uFE0F', '\uFEFF', '\uD83D', '\uDE00', '\u{E0041}'];
  for (const c of bad) {
    assert.equal(cleanName(`A${c}nn`), 'Ann', c.codePointAt(0)!.toString(16));
    assert.equal(cleanName(`${c}בן${c}`), 'בן');
    assert.equal(cleanName(c + c), '');
  }
  assert.equal(cleanName('  Ann\n\t\u00A0 Lee\u2028'), 'Ann Lee');
  assert.equal(cleanName('\u0301\u0301'), '', 'accents on nothing');
  for (const odd of [undefined, null, 7, {}, ['Ann']]) assert.equal(cleanName(odd), '');
});

test('long names are cut between characters', () => {
  assert.equal(cleanName('x'.repeat(40)), 'x'.repeat(NAME_LENGTH));
  assert.equal(cleanName('x'.repeat(13) + '😀'), 'x'.repeat(13));
  assert.equal(cleanName('x'.repeat(12) + '😀'), 'x'.repeat(12) + '😀');
  assert.equal(cleanName('x'.repeat(11) + '👩‍🚀'), 'x'.repeat(11) + '👩', 'no joiner left at the end');
  assert.equal(cleanName('\u200B'.repeat(20) + 'Ann'), 'Ann', 'hidden characters do not use up the length');
  for (const name of ['x'.repeat(13) + ' y', 'שׁ'.repeat(9), '👨‍👩‍👧‍👦👨‍👩‍👧‍👦', '❤\u200B\uFE0F']) {
    const once = cleanName(name);
    assert.ok(once.length <= NAME_LENGTH && !/\p{Cs}/u.test(once));
    assert.equal(cleanName(once), once);
  }
});

test('names from elsewhere always show as something', () => {
  assert.deepEqual(shownNames(['Ann', '\u200B', 5, '\u202EDee']), ['Ann', '#2', '#3', 'Dee']);
});
