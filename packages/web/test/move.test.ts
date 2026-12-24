/** Moving a game to another device: online/firebase.ts on both devices, on a database in memory that follows database.rules.json. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createGame, legalActions } from '../../engine/src/index.ts';
import type { MoveOffer, Moving, OnlineBackend, OnlineRoom, RoomEvents } from '../src/online/backend.ts';
import { readMoveRequest, readParcel, readSaved } from '../src/online/move.ts';
import type { Session } from '../src/session/session.ts';
import { people, refused } from './fake/firebase.ts';

registerHooks({
  resolve: (name, context, next) =>
    next(name.startsWith('firebase/') ? new URL('./fake/firebase.ts', import.meta.url).href : name, context),
});
let ticket: string | null = null;
Object.assign(globalThis, { sessionStorage: { getItem: () => ticket, setItem: (_: string, value: string) => { ticket = value; }, removeItem: () => {} } });

let tabs = 0;
async function tab(uid: string) {
  people.next = uid;
  const { backend } = (await import(`../src/online/firebase.ts?move=${tabs++}`)) as { backend: OnlineBackend };
  const seen = { code: '', session: null as Session | null, gone: false };
  const events: RoomEvents = { lobby: (l) => { seen.code = l.code; }, session: (s) => { seen.session = s; }, gone: () => { seen.gone = true; } };
  /** Do something as this person. */
  const as = <T>(what: () => Promise<T>) => { people.next = uid; return what(); };
  return { backend, events, seen, as };
}
type Tab = Awaited<ReturnType<typeof tab>>;
const settle = () => new Promise((done) => setTimeout(done, 30));
const saved = () => ({ names: ['Ann', 'Computer 1'], hide: false, difficulty: 'easy' as const, color: 2, state: createGame({ players: 2, seed: 'x' }) });

async function offer(from: Tab, what: Moving) {
  const news = { done: false, failed: '' };
  const made: MoveOffer = await from.as(() => from.backend.move!.offer(() => what, { done: () => { news.done = true; }, failed: (code) => { news.failed = code; } }));
  return { made, news };
}
/** Make the first legal move of whoever's turn it is, and see it arrive everywhere. */
async function playOn(sessions: Session[]) {
  const player = sessions[0]!.view().turn.player;
  const mine = sessions.find((s) => s.seat() === player)!;
  const before = JSON.stringify(mine.view());
  assert.equal(await mine.send(legalActions(mine.view(), player)[0]!), null);
  await settle();
  assert.notEqual(JSON.stringify(mine.view()), before);
  for (const s of sessions) assert.deepEqual([s.view().buildings, s.view().trails], [mine.view().buildings, mine.view().trails]);
}
async function match(names: [string, string]) {
  const [host, guest] = [await tab(names[0]), await tab(names[1])];
  const hostRoom = await host.as(() => host.backend.create('Ann', host.events));
  await settle();
  const guestRoom = await guest.as(() => guest.backend.join(host.seen.code, 'Ben', guest.events));
  await settle();
  await hostRoom.start();
  await settle();
  ticket = JSON.stringify({ code: host.seen.code, firebase: true });
  return { host, guest, hostRoom, guestRoom };
}
async function move(from: Tab, room: OnlineRoom, to: Tab) {
  const { made, news } = await offer(from, { room });
  assert.equal(await to.as(() => to.backend.move!.waits(made.code)), true);
  const moved = await to.as(() => to.backend.move!.take(made.code, to.events));
  await settle();
  assert.ok('room' in moved && news.done);
  room.leave(); // what the menu does on the old device
  await settle();
  return moved.room;
}

test('a game saved on one device goes to the other, once', async () => {
  const [pc, phone, late] = [await tab('pc'), await tab('phone'), await tab('late')];
  const text = JSON.stringify(saved());
  const { made, news } = await offer(pc, { saved: text });
  assert.equal(await phone.as(() => phone.backend.move!.waits(made.code)), true);
  const moved = await phone.as(() => phone.backend.move!.take(made.code, phone.events));
  assert.deepEqual(moved, { saved: text });
  await settle();
  assert.ok(news.done);
  assert.equal(await late.as(() => late.backend.move!.waits(made.code)), false);
  await assert.rejects(late.as(() => late.backend.move!.take(made.code, late.events)), /noRoom/);
});

test('a second device cannot take the code of the first, and closing the window ends the code', async () => {
  const [pc, phone] = [await tab('pc2'), await tab('phone2')];
  const { made, news } = await offer(pc, { saved: JSON.stringify(saved()) });
  await assert.rejects(pc.as(() => pc.backend.move!.take(made.code, pc.events)), /moveSame/);
  made.close();
  await settle();
  await assert.rejects(phone.as(() => phone.backend.move!.take(made.code, phone.events)), /noRoom/);
  assert.deepEqual(news, { done: false, failed: '' });
});

test('a guest goes on from another device, and the game goes on for both', async () => {
  const { host, guest, guestRoom } = await match(['h1', 'g1']);
  const phone = await tab('g1-phone');
  await move(guest, guestRoom, phone);
  assert.equal(phone.seen.session!.seat(), 1);
  assert.deepEqual(phone.seen.session!.names, ['Ann', 'Ben']);
  for (let i = 0; i < 6; i++) await playOn([host.seen.session!, phone.seen.session!]);
  assert.equal(host.seen.gone || phone.seen.gone, false);
});

test('the host goes on from another device, which is the referee from then on', async () => {
  const { host, guest, hostRoom } = await match(['h2', 'g2']);
  const phone = await tab('h2-phone');
  const old = host.seen.session!;
  const room = await move(host, hostRoom, phone);
  assert.equal(phone.seen.session!.seat(), 0);
  assert.equal(guest.seen.gone, false, 'the old device leaving must not close the room');
  assert.equal(await old.send(legalActions(old.view(), 0)[0] ?? { type: 'endTurn', player: 0 }), 'hostAway');
  for (let i = 0; i < 6; i++) await playOn([phone.seen.session!, guest.seen.session!]);
  room.leave();
  await settle();
  assert.equal(guest.seen.gone, true);
  assert.deepEqual(refused, []);
});

test('what another device sends is checked before it is used', () => {
  assert.ok(readSaved(JSON.stringify(saved())));
  const bad = (change: object) => assert.equal(readSaved(JSON.stringify({ ...saved(), ...change })), null);
  bad({ names: ['Ann'] });
  bad({ color: 9 });
  bad({ difficulty: '<b>' });
  bad({ state: { ...saved().state, phase: '<img src=x>' } });
  bad({ state: null });
  assert.equal(readParcel(JSON.stringify({ room: '../etc' })), null);
  assert.equal(readParcel('nonsense'), null);
  assert.equal(readMoveRequest(JSON.stringify({ type: 'moveSeat', to: 'a/b' })), null);
  assert.equal(readMoveRequest(JSON.stringify({ type: 'endTurn' })), null);
});
