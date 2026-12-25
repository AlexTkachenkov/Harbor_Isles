import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RemoteSession, watch, type Snapshot } from '../src/session/remote.ts';
import en from '../src/i18n/en.json' with { type: 'json' };

const ticket = { code: 'ABCDEF', token: 'secret' };
const lobby: Snapshot = { code: 'ABCDEF', seat: 0, names: ['Ann'], colors: [0], view: null, events: [] };
const busy = () => new Response('{"error":"tooManyRequests"}', { status: 429, headers: { 'retry-after': '1' } });

test('a seat survives "too many requests": the stream is asked for again after the wait', async (t) => {
  const asked: number[] = [];
  t.mock.method(globalThis, 'fetch', async () => {
    asked.push(Date.now());
    return asked.length === 1 ? busy() : new Response(`data: ${JSON.stringify(lobby)}\n\n`);
  });
  let gone = false;
  await new Promise<void>((resolve) => {
    const stop = watch(ticket, (s) => { assert.deepEqual(s, lobby); stop(); resolve(); }, () => { gone = true; });
  });
  assert.equal(gone, false);
  assert.ok(asked[1]! - asked[0]! >= 950);
});

test('an action refused for asking too often has a text to show', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => busy());
  const error = await new RemoteSession(ticket, lobby).send({ type: 'rollDice', player: 0 });
  assert.equal(error, 'tooManyRequests');
  assert.ok(`error.${error}` in en);
});
