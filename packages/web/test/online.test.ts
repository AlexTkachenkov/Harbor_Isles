/** The lobby over Firebase: online/firebase.ts as every player's browser runs it, on a database in memory. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { Lobby, OnlineBackend, RoomEvents } from '../src/online/backend.ts';
import type { Session } from '../src/session/session.ts';
import type { Link } from '../src/stereo/duo-protocol.ts';
import { closeTab, hostWrites, older, people, refused, stored, watchWrites } from './fake/firebase.ts';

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

test('messages and whispers reach only their readers, under the rules as they are', async () => {
  const tabs = { ann: await tab('ann3'), ben: await tab('ben3'), cal: await tab('cal3') };
  people.next = 'ann3';
  const host = await tabs.ann.backend.create('Ann', tabs.ann.events);
  await settle();
  const { code } = tabs.ann.seen.lobby!;
  for (const who of ['ben', 'cal'] as const) {
    people.next = `${who}3`;
    await tabs[who].backend.join(code, who, tabs[who].events);
  }
  await settle();
  await host.start();
  await settle();
  const session = (t: Awaited<ReturnType<typeof tab>>) => t.seen.session!;
  const texts = (t: Awaited<ReturnType<typeof tab>>) => session(t).chat!.all().map((m) => m.text);
  let boards = 0;
  for (const t of Object.values(tabs)) session(t).subscribe(() => { boards++; });

  assert.equal(await session(tabs.ann).chat!.say('hello <all>', null), null);
  assert.equal(await session(tabs.ben).chat!.say(' for Cal ', 2), null);
  assert.equal(await session(tabs.cal).chat!.say('for Ann', 0), null);
  await settle();
  assert.deepEqual(texts(tabs.ann), ['hello <all>', 'for Ann'], 'a whisper between guests is not shown to the host');
  assert.deepEqual(texts(tabs.ben), ['hello <all>', 'for Cal']);
  assert.deepEqual(texts(tabs.cal), ['hello <all>', 'for Cal', 'for Ann']);
  assert.equal(boards, 0, 'talking does not disturb the board');

  assert.equal(await session(tabs.ben).chat!.say('   ', null), 'emptyMessage');
  assert.equal(await session(tabs.ben).chat!.say('me', 1), 'badRequest');
  // A message and a move at the same moment each get their own answer.
  const [talk, move] = await Promise.all([
    session(tabs.ben).chat!.say('both', null), session(tabs.ben).send({ type: 'nonsense' } as never)]);
  assert.equal(talk, null);
  assert.match(String(move), /unknownAction|notYourTurn/);
  for (let i = 0; i < 3; i++) assert.equal(await session(tabs.ben).chat!.say(`${i}`, null), null);
  assert.equal(await session(tabs.ben).chat!.say('too many', null), 'chatTooFast');

  // Everybody still has their own part of it after a reload, the host too.
  const before = Object.fromEntries(Object.entries(tabs).map(([who, t]) => [who, texts(t)]));
  for (const who of ['ann', 'cal'] as const) {
    ticket = JSON.stringify({ code, firebase: true });
    const later = await tab(`${who}3`);
    let fresh = 0;
    const { session: show } = later.events;
    later.events.session = (s) => { show(s); s.chat!.subscribe((_, old) => { if (!old) fresh++; }); };
    await later.backend.resume(later.events);
    await settle();
    assert.deepEqual(texts(later), before[who]);
    assert.equal(fresh, 0, 'nothing old is announced as new');
  }
  assert.deepEqual(refused, [], 'the rules allowed every write');
});

test('spam costs no more than its answer, and rules older than the chat leave nobody stuck', async () => {
  const [ann, ben] = [await tab('ann4'), await tab('ben4')];
  people.next = 'ann4';
  const host = await ann.backend.create('Ann', ann.events);
  await settle();
  const { code } = ann.seen.lobby!;
  people.next = 'ben4';
  await ben.backend.join(code, 'Ben', ben.events);
  await settle();
  await host.start();
  await settle();
  const talk = ben.seen.session!.chat!;
  for (let i = 0; i < 5; i++) assert.equal(await talk.say('字'.repeat(200), null), null);
  const mine = () => stored(`rooms/${code}/replies/ben4`) as { chat: string; said: { id: number; error?: string } };
  const { chat } = mine(), secret = stored(`secrets/${code}`);
  let writes = 0;
  const stop = watchWrites((path) => { if (/chat|secrets/.test(path)) writes++; });
  assert.equal(await talk.say('one more', null), 'chatTooFast');
  assert.equal(await talk.say('\u200B', null), 'emptyMessage');
  stop();
  assert.equal(writes, 0, 'a refused message sends no chat and saves nothing');
  assert.equal(mine().chat, chat);
  assert.equal(stored(`secrets/${code}`), secret);
  assert.equal(mine().said.error, 'emptyMessage');

  older.refuse = /replies\/[^/]+\/(chat|said)/;
  assert.equal(await ann.seen.session!.chat!.say('hello?', null), null);
  void talk.say('lost', null);
  await settle();
  assert.equal(stored(`rooms/${code}/actions`), null, 'the queue is free again');
  assert.match(String(await ben.seen.session!.send({ type: 'nonsense' } as never)), /unknownAction|notYourTurn/);
  older.refuse = null;
});

test('a chat that a dishonest host made up is not shown', async () => {
  const [ann, ben] = [await tab('ann5'), await tab('ben5')];
  people.next = 'ann5';
  const host = await ann.backend.create('Ann', ann.events);
  await settle();
  const { code } = ann.seen.lobby!;
  people.next = 'ben5';
  await ben.backend.join(code, 'Ben', ben.events);
  await settle();
  await host.start();
  await settle();
  const place = `rooms/${code}/replies/ben5/chat`;
  const one = { n: 1, from: 0, to: null, text: 'x' };
  for (const bad of ['not json', JSON.stringify([{ ...one, from: '<img src=x onerror=alert(1)>' }]), JSON.stringify([{ ...one, text: { html: 'x' } }])]) {
    await hostWrites('ann5', place, bad);
    await settle();
    assert.deepEqual(ben.seen.session!.chat!.all(), []);
  }
  await assert.rejects(hostWrites('ann5', place, 'x'.repeat(40_001)), /denied/i, 'the rules limit its size');
  await assert.rejects(hostWrites('ann5', `rooms/${code}/replies/ben5/more`, 'x'), /denied/i);
  await assert.rejects(hostWrites('ben5', place, '[]'), /denied/i, 'only the host writes there');
  await hostWrites('ann5', place, JSON.stringify([{ ...one, text: '<b>\u202Ehi</b>' }]));
  await settle();
  assert.deepEqual(ben.seen.session!.chat!.all().map((m) => m.text), ['<b>hi</b>'], 'cleaned here too; the screen escapes the rest');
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
