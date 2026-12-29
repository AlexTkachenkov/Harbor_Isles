/** The lobby over Firebase: online/firebase.ts as every player's browser runs it, on a database in memory. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { Lobby, OnlineBackend, RoomEvents } from '../src/online/backend.ts';
import type { Session } from '../src/session/session.ts';
import { closeTab, people, refused } from './fake/firebase.ts';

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

/** Be the beta (edition.ts) while this runs. */
async function inBeta<T>(run: () => Promise<T>): Promise<T> {
  const page = globalThis as { HARBOR_EDITION?: string };
  page.HARBOR_EDITION = 'beta_chat';
  try { return await run(); } finally { delete page.HARBOR_EDITION; }
}

test('in the beta, messages and whispers reach only their readers, under the rules as they are', () => inBeta(async () => {
  const tabs = { ann: await tab('ann2'), ben: await tab('ben2'), cal: await tab('cal2') };
  people.next = 'ann2';
  const host = await tabs.ann.backend.create('Ann', tabs.ann.events);
  await settle();
  const { code } = tabs.ann.seen.lobby!;
  for (const who of ['ben', 'cal'] as const) {
    people.next = `${who}2`;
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
    const later = await tab(`${who}2`);
    let fresh = 0;
    const { session: show } = later.events;
    later.events.session = (s) => { show(s); s.chat!.subscribe((_, old) => { if (!old) fresh++; }); };
    await later.backend.resume(later.events);
    await settle();
    assert.deepEqual(texts(later), before[who]);
    assert.equal(fresh, 0, 'nothing old is announced as new');
  }
  assert.deepEqual(refused, [], 'the rules allowed every write');
}));

test('the regular game has no chat, and passes none on', async () => {
  const [ann, ben] = [await tab('ann3'), await tab('ben3')];
  people.next = 'ann3';
  const host = await ann.backend.create('Ann', ann.events);
  await settle();
  people.next = 'ben3';
  await ben.backend.join(ann.seen.lobby!.code, 'Ben', ben.events);
  await settle();
  await host.start();
  await settle();
  for (const t of [ann, ben]) assert.equal(t.seen.session!.chat, undefined);
  assert.match(String(await ben.seen.session!.send({ type: 'chat', text: 'hi', to: null } as never)), /unknownAction|notYourTurn/);
});

test('the beta and the regular game never meet in a room', async () => {
  const regular = { ann: await tab('ann4'), ben: await tab('ben4') };
  people.next = 'ann4';
  await regular.ann.backend.create('Ann', regular.ann.events);
  await settle();
  const { code } = regular.ann.seen.lobby!;
  const betaCode = await inBeta(async () => {
    const [cal, dee] = [await tab('cal4'), await tab('dee4')];
    people.next = 'cal4';
    await cal.backend.create('Cal', cal.events);
    await settle();
    people.next = 'dee4';
    await assert.rejects(dee.backend.join(code, 'Dee', dee.events), /regularCode/);
    const made = cal.seen.lobby!.code;
    await dee.backend.join(made.toLowerCase().replace(/^o/, '0'), 'Dee', dee.events);
    await settle();
    assert.deepEqual(dee.seen.lobby!.names, ['Cal', 'Dee'], 'a zero for the letter O is understood');
    return made;
  });
  people.next = 'ben4';
  await assert.rejects(regular.ben.backend.join(betaCode, 'Ben', regular.ben.events), /betaCode/);
  await assert.rejects(regular.ben.backend.join('ZZZZZZ', 'Ben', regular.ben.events), /noRoom/);
});
