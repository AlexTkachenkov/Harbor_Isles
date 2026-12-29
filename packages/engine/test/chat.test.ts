import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAT_BURST, CHAT_KEPT, CHAT_LENGTH, cleanText, heardBy, readChat, say, type ChatMessage } from '../src/index.ts';

const said = (chat: ChatMessage[], from: number, to: unknown, text: unknown, now: number, players = 3) => {
  const result = say(chat, from, to, text, players, now);
  if (!result.ok) throw new Error(result.error);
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

test('a chat out of another browser is checked', () => {
  const chat = said([], 0, 1, '<b>hi</b>', 5);
  assert.deepEqual(readChat(JSON.parse(JSON.stringify(chat))), chat, 'the screen escapes the text');
  for (const bad of [null, 'x', {}, [null], [{ ...chat[0], from: '"><img>' }], [{ ...chat[0], to: 9 }], [{ ...chat[0], n: 'x' }], [{ ...chat[0], text: 1 }]]) assert.deepEqual(readChat(bad), []);
});
