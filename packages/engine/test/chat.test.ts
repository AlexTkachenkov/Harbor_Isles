import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAT_BURST, CHAT_KEPT, CHAT_LENGTH, CHAT_SIZE, cleanText, heardBy, readChat, say, type ChatMessage } from '../src/index.ts';

const said = (chat: ChatMessage[], from: number, to: unknown, text: unknown, now: number, players = 3) => {
  const result = say(chat, from, to, text, players, now);
  assert.ok(result.ok);
  return result.chat;
};

test('a whisper is heard by its two ends only', () => {
  let chat = said([], 0, null, 'hello', 1000);
  chat = said(chat, 1, 2, 'psst', 1000);
  assert.deepEqual(heardBy(chat, 0).map((m) => m.text), ['hello']);
  for (const seat of [1, 2]) assert.deepEqual(heardBy(chat, seat).map((m) => m.text), ['hello', 'psst']);
  assert.ok(chat[1]!.n > chat[0]!.n, 'two at the same moment stay in order');
});

test('text is one short line', () => {
  assert.equal(cleanText('  a\n\u0000 b\u202Ec '), 'a bc');
  assert.equal(cleanText('שלום 👋🏽'), 'שלום 👋🏽');
  assert.equal(cleanText('\ud83d'), '', 'half a character');
  assert.equal([...cleanText('😀'.repeat(500))].length, CHAT_LENGTH);
  // As a guest's move it has to stay under the 1000 characters that database.rules.json allows.
  for (const c of ['😀', '"', '\\', 'א']) assert.ok(JSON.stringify({ type: 'chat', text: cleanText(c.repeat(500)), to: 3 }).length < 1000);
  for (const bad of [undefined, null, 5, {}, ['x'], '', ' \n ']) assert.deepEqual(say([], 0, null, bad, 2, 1), { ok: false, error: 'emptyMessage' });
});

test('whispers go to another player of this game', () => {
  for (const to of [0, 2, -1, 0.5, '1', {}]) assert.deepEqual(say([], 0, to, 'x', 2, 1), { ok: false, error: 'badRequest' });
});

test('nobody can flood the chat, and only the last messages are kept', () => {
  let chat: ChatMessage[] = [];
  for (let i = 0; i < CHAT_BURST.messages; i++) chat = said(chat, 0, null, 'x', 1000);
  assert.deepEqual(say(chat, 0, null, 'x', 2, 1500), { ok: false, error: 'chatTooFast' });
  chat = said(chat, 1, null, 'others still can', 1500);
  chat = said(chat, 0, null, 'and later again', 1100 + CHAT_BURST.within);
  for (let i = 1; i < 80; i++) chat = said(chat, 1, null, `m${i}`, i * 1e6);
  assert.equal(chat.length, CHAT_KEPT);
  assert.equal(chat.at(-1)!.text, 'm79');
});

test('a message cannot hide anything, look empty or spill over the lines around it', () => {
  // Zero-width, direction and filler characters, an empty braille cell, a tag character, a private-use one, a control one.
  for (const c of ['\u200B', '\u200C', '\u200D', '\u200E', '\u200F', '\u061C', '\u00AD', '\u2060', '\u2066', '\u2069', '\u202E', '\u3164', '\u2800', '\uFEFF', '\u{E0041}', '\uE000', '\x1B']) {
    assert.equal(cleanText(`a${c}b`), 'ab', c.codePointAt(0)!.toString(16));
    assert.deepEqual(say([], 0, null, c + c, 2, 1), { ok: false, error: 'emptyMessage' });
  }
  assert.equal(cleanText('one\u2028two\u2029three\r\nfour'), 'one two three four');
  assert.equal(cleanText(`e${'\u0301'.repeat(190)}!`).normalize('NFD').match(/\p{M}/gu)!.length <= 5, true, 'accents piled up');
  for (const text of ['שָׁלוֹם לְכֻלָּם', 'مُحَمَّدٌ', 'Tiếng Việt', '👨‍👩‍👧 ❤️ 1️⃣', 'a < b && c > "d"']) assert.equal(cleanText(text), text.normalize('NFC'), 'ordinary text stays');
  const start = performance.now();
  cleanText('\u0301'.repeat(20_000_000));
  assert.ok(performance.now() - start < 200, 'a huge text is not worked through');
});

test('a chat out of another browser is checked', () => {
  const chat = said([], 0, 1, '<b>hi</b>', 5), one = chat[0]!;
  assert.deepEqual(readChat(JSON.stringify(chat)), chat, 'the screen escapes the text');
  assert.deepEqual(readChat(JSON.stringify([{ ...one, text: 'a\u202Eb', html: '<img>', __proto__: { x: 1 } }])), [{ ...one, text: 'ab' }], 'cleaned again, and nothing extra');
  const bad = [null, 'x', {}, [null], [{ ...one, from: '"><img>' }], [{ ...one, to: 9 }], [{ ...one, to: 0 }], [{ ...one, n: 'x' }], [{ ...one, n: 1e308 }], [{ ...one, text: 1 }],
    [{ ...one, text: '\u200B' }], Array(CHAT_KEPT + 1).fill(one)];
  for (const value of bad) assert.deepEqual(readChat(JSON.stringify(value)), []);
  for (const sent of [undefined, null, 5, chat, '{', '', '['.repeat(CHAT_SIZE), JSON.stringify([{ ...one, text: 'x'.repeat(CHAT_SIZE) }])]) assert.deepEqual(readChat(sent), []);
});

test('the longest chat there can be fits in what the database rules allow', () => {
  for (const c of ['😀', '"', '字']) {
    let chat: ChatMessage[] = [];
    for (let i = 0; i < CHAT_KEPT; i++) chat = said(chat, i % 2, 2, c.repeat(500), 1.8e12 + i * 1e6);
    assert.ok(JSON.stringify(chat).length < CHAT_SIZE);
  }
});
