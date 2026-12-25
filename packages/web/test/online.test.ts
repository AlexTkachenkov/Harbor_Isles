/** The lobby over Firebase: online/firebase.ts as every player's browser runs it, on a database in memory. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { Lobby, OnlineBackend, RoomEvents } from '../src/online/backend.ts';
import type { Session } from '../src/session/session.ts';
import type { Link } from '../src/stereo/duo-protocol.ts';
import { closeTab, people, refused } from './fake/firebase.ts';

registerHooks({
  resolve: (name, context, next) =>
    next(name.startsWith('firebase/') ? new URL('./fake/firebase.ts', import.meta.url).href : name, context),
});
let ticket: string | null = null;
Object.assign(globalThis, { sessionStorage: { getItem: () => ticket, setItem: (_: string, value: string) => { ticket = value; }, removeItem: () => {} } });

let tabs = 0;
/** A browser tab: its own copy of the page's code. The same name again is that player after a reload. */
async function tab(uid: string, reload = true) {
  if (reload) closeTab(uid);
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

test('while the host is away one move waits, and nobody is stuck once they are back', async () => {
  const [ann, ben] = [await tab('ann2'), await tab('ben2')];
  people.next = 'ann2';
  const host = await ann.backend.create('Ann', ann.events);
  await settle();
  const annTicket = ticket;
  people.next = 'ben2';
  await ben.backend.join(ann.seen.lobby!.code, 'Ben', ben.events);
  await settle();
  const benTicket = ticket;
  await host.start();
  await settle();
  // Until it is Ben's turn. In the setup everybody places a settlement and then a road.
  for (let i = 0; ben.seen.session!.view().turn.player !== 1; i++) {
    assert.ok(i < 9);
    assert.equal(await ann.seen.session!.send(ann.seen.session!.legal()[0]!), null);
    await settle();
  }

  closeTab('ann2');
  const before = refused.length;
  const game = ben.seen.session!;
  const [first, other] = game.legal();
  const buildings = (s: Session) => JSON.stringify(s.view().buildings);
  const empty = buildings(game);
  const waiting = game.send(first!);
  assert.equal(await game.send(other!), 'hostAway', 'a second move is refused at once');
  assert.equal(refused.length, before + 1);

  // A fresh page of Ben's knows nothing of the move that waits, and is told the same.
  ticket = benTicket;
  const benAgain = await tab('ben2', false);
  await benAgain.backend.resume(benAgain.events);
  await settle();
  const later = benAgain.seen.session!;
  assert.equal(await later.send(other!), 'hostAway');

  ticket = annTicket;
  const annAgain = await tab('ann2');
  await annAgain.backend.resume(annAgain.events);
  await settle();
  assert.equal(await waiting, null, 'the move that waited was played');
  assert.notEqual(buildings(later), empty);
  assert.equal(buildings(later), buildings(annAgain.seen.session!));
  assert.equal(await later.send(later.legal()[0]!), null, 'and the next one goes through');
});

test('two linked phones: every press arrives once and in order, though the rules hold one at a time', async () => {
  const phone = async (uid: string) => {
    people.next = uid;
    return ((await import(`../src/stereo/duo-link.ts?tab=${tabs++}`)) as { link: Link }).link;
  };
  const got: string[] = [];
  const heard: string[] = [];
  const first = await (await phone('one')).host({ joined: () => {}, left: () => {}, tap: (text) => got.push(text) });
  first.settings('{"side":1}');
  const second = await (await phone('two')).mirror(first.code, { screen: () => {}, settings: (text) => heard.push(text), ended: () => {} });
  await settle();
  assert.deepEqual(heard, ['{"side":1}'], 'the settings pass the check on replies');
  const presses = Array.from({ length: 6 }, (_, i) => JSON.stringify({ do: 'press', act: 'x', arg: String(i), on: '' }));
  presses.forEach(second.tap);
  await settle();
  assert.deepEqual(got, presses);

  // The first phone is asleep: presses wait here, and arrive when it is back.
  closeTab('one');
  got.length = 0;
  presses.forEach(second.tap);
  await settle();
  assert.equal(got.length, 0);
  people.next = 'one';
  await (await phone('one')).host({ joined: () => {}, left: () => {}, tap: (text) => got.push(text) }, first.code);
  await new Promise((done) => setTimeout(done, 300));
  assert.deepEqual(got, presses);
  second.close();
});
