/** The lobby over Firebase: online/firebase.ts as every player's browser runs it, on a database in memory. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { Lobby, OnlineBackend, RoomEvents } from '../src/online/backend.ts';
import type { Session } from '../src/session/session.ts';
import { closeTab, people, refused } from './fake/firebase.ts';
import { serverBackend } from '../src/online/server.ts';

registerHooks({
  resolve: (name, context, next) =>
    next(name.startsWith('firebase/') ? new URL('./fake/firebase.ts', import.meta.url).href : name, context),
});
let ticket: string | null = null;
Object.assign(globalThis, { sessionStorage: { getItem: () => ticket, setItem: (_: string, value: string) => { ticket = value; }, removeItem: () => {} } });

let tabs = 0;
/** A browser tab: its own copy of the page's code. The same name again is that player after a reload. */
async function tab(uid: string) {
  closeTab(uid);
  people.next = uid;
  const { backend } = (await import(`../src/online/firebase.ts?tab=${tabs++}`)) as { backend: OnlineBackend };
  const seen = { lobby: null as Lobby | null, session: null as Session | null };
  const events: RoomEvents = { lobby: (l) => { seen.lobby = l; }, session: (s) => { seen.session = s; }, gone: () => {} };
  return { backend, events, seen };
}
const settle = () => new Promise((done) => setTimeout(done, 30));
const shown = (t: Awaited<ReturnType<typeof tab>>) => [t.seen.lobby!.names, t.seen.lobby!.colors];

test('names and colours change in the lobby, for everyone, under the rules as they are', async () => {
  const [ann, ben, cal] = [await tab('ann'), await tab('ben'), await tab('cal')];
  people.next = 'ann';
  let host = await ann.backend.create('Ann', ann.events);
  await settle();
  const { code } = ann.seen.lobby!;
  assert.deepEqual(shown(ann), [['Ann'], [0]]);
  assert.equal(ann.seen.lobby!.hostRefers, true, 'the host\u2019s browser referees: the menus say so');

  await host.change({ color: 1 });
  people.next = 'ben';
  const guest = await ben.backend.join(code, 'Ben', ben.events);
  await settle();
  for (const t of [ann, ben]) assert.deepEqual(shown(t), [['Ann', 'Ben'], [1, 0]], 'the usual colour of the seat was taken');

  await guest.change({ name: '  Benny ', color: 3 });
  await host.change({ name: 'Annie' });
  await settle();
  for (const t of [ann, ben]) assert.deepEqual(shown(t), [['Annie', 'Benny'], [1, 3]]);

  // Both want the same free colour at the same moment: one gets it, the other is told.
  const both = await Promise.allSettled([guest.change({ color: 2 }), host.change({ color: 2 })]);
  assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1);
  assert.match(String((both.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason), /colorTaken/);
  await settle();
  const [, colors] = shown(ann) as [string[], number[]];
  assert.ok(colors.includes(2) && colors[0] !== colors[1]);
  assert.deepEqual(shown(ben), shown(ann));

  await assert.rejects(guest.change({ name: '   ' }), /needName/);
  await assert.rejects(guest.change({ color: 7 }), /badAction/);

  // The host reloads in the lobby, and what was picked is still there.
  const before = shown(ann);
  const again = await tab('ann');
  host = (await again.backend.resume(again.events))!;
  await settle();
  assert.deepEqual(shown(again), before);

  people.next = 'cal';
  const third = await cal.backend.join(code, 'Cal', cal.events);
  await settle();
  assert.equal(new Set(cal.seen.lobby!.colors).size, 3);
  third.leave();
  await settle();
  assert.deepEqual(shown(ben), before, 'who stays keeps their colour');

  await host.start();
  await settle();
  for (const t of [again, ben]) {
    assert.deepEqual(t.seen.session!.names, before[0]);
    assert.deepEqual(t.seen.session!.colors, before[1]);
  }
  await assert.rejects(host.change({ name: 'Late' }), /alreadyStarted/);
  // To the running game this is a move it doesn't know; whose turn comes first is random, and that is checked before.
  await assert.rejects(guest.change({ color: 0 }), /unknownAction|notYourTurn/);
  assert.deepEqual(ben.seen.session!.colors, before[1]);

  // Both reload in the middle of the game.
  for (const uid of ['ann', 'ben']) {
    const later = await tab(uid);
    await later.backend.resume(later.events);
    await settle();
    assert.deepEqual(later.seen.session!.colors, before[1]);
    assert.deepEqual(later.seen.session!.names, before[0]);
  }
  assert.deepEqual(refused, [], 'the rules allowed every write');
});

test('a room on the self-hosted server says the server referees', async () => {
  const realFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  const lobby = { code: 'ABCDEF', seat: 0, names: ['Ann'], colors: [0], view: null, events: [] };
  globalThis.fetch = (async (path: string) => {
    if (path === '/api/rooms') return new Response(JSON.stringify({ code: 'ABCDEF', token: 't' }));
    return new Response(new ReadableStream({ start: (c) => c.enqueue(encoder.encode(`data: ${JSON.stringify(lobby)}\n\n`)) }));
  }) as typeof fetch;
  try {
    const seen: Lobby[] = [];
    const room = await serverBackend.create('Ann', { lobby: (l) => seen.push(l), session() {}, gone() {} });
    await settle();
    assert.equal(seen[0]?.hostRefers, false);
    room.leave();
  } finally {
    globalThis.fetch = realFetch;
  }
});
