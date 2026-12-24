/** R8.8 along every way to play: what reaches another player's page never tells that somebody holds a Landmark. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createGame, publicPoints, totalPoints, type GameEvent, type GameState } from '../../engine/src/index.ts';
import { simpleBot } from '../../ai/src/index.ts';
import { Rooms, type Snapshot } from '../../server/src/rooms.ts';
import type { OnlineBackend, RoomEvents } from '../src/online/backend.ts';
import { pointsShown } from '../src/points.ts';
import { LocalSession } from '../src/session/local.ts';
import type { Session } from '../src/session/session.ts';
import { closeTab, people, refused } from './fake/firebase.ts';

registerHooks({
  resolve: (name, context, next) =>
    next(name.startsWith('firebase/') ? new URL('./fake/firebase.ts', import.meta.url).href : name, context),
});

/** The same "random" words in every run, and a note of all that were asked for. */
let word = 1;
const words: number[][] = [];
crypto.getRandomValues = ((into: Uint32Array) => {
  for (let i = 0; i < into.length; i++) into[i] = (word = (word * 48271) % 2147483647) * 2;
  words.push([...into]);
  return into;
}) as unknown as typeof crypto.getRandomValues;

/** Fails if this player's page got anything that points to a Landmark in somebody else's hand. */
function clean(view: GameState, seat: number, events: GameEvent[]) {
  if (view.winner !== null) return;
  const rest = { ...view, players: view.players.map((p, i) => (i === seat ? null : p)) };
  assert.doesNotMatch(JSON.stringify(rest), /landmark/);
  assert.ok(view.deck.every((c) => c === 'guard'));
  assert.deepEqual(view.rng, [0, 0, 0, 0]);
  view.players.forEach((_, i) => { if (i !== seat) assert.equal(totalPoints(view, i), publicPoints(view, i)); });
  for (const e of events) if (e.type === 'cardBought' && e.player !== seat) assert.equal(e.card, null);
}
const mover = (s: GameState) => (s.turn.phase === 'discard' ? Number(Object.keys(s.discards)[0]) : s.turn.player);
const landmarks = (s: GameState) => s.players.flatMap((p) => p.cards).filter((c) => c === 'landmark').length;
const settle = () => new Promise((done) => setTimeout(done, 30));

let tabs = 0;
async function tab(uid: string) {
  closeTab(uid);
  people.next = uid;
  const { backend } = (await import(`../src/online/firebase.ts?secret=${tabs++}`)) as { backend: OnlineBackend };
  const seen = { session: null as Session | null };
  const events: RoomEvents = {
    lobby: () => {},
    session: (s) => {
      seen.session = s;
      clean(s.view(), s.seat(), []);
      s.subscribe((news) => clean(s.view(), s.seat(), news));
    },
    gone: () => {},
  };
  return { backend, events, seen };
}

test('R8.8 online through Firebase: a whole game, with a reload in the middle', async () => {
  let ticket: string | null = null;
  Object.assign(globalThis, { sessionStorage: { getItem: () => ticket, setItem: (_: string, v: string) => { ticket = v; }, removeItem: () => {} } });
  const players = [await tab('ann'), await tab('ben'), await tab('cal')];
  people.next = 'ann';
  const host = await players[0]!.backend.create('Ann', players[0]!.events);
  await settle();
  const { code } = JSON.parse(ticket!) as { code: string };
  for (const [i, uid] of [[1, 'ben'], [2, 'cal']] as const) {
    people.next = uid;
    await players[i]!.backend.join(code, uid, players[i]!.events);
  }
  await settle();
  words.length = 0;
  await host.start();
  await settle();

  // The deal comes from four whole random words. A text seed would be cut to one, which the board gives away.
  const { board } = players[0]!.seen.session!.view();
  assert.ok(words.some((w) => w.length === 4 && JSON.stringify(createGame({ players: 3, seed: w as [number, number, number, number] }).board) === JSON.stringify(board)));

  const bot = simpleBot(() => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32);
  let most = 0;
  for (let steps = 0; steps < 3000; steps++) {
    const view = players[0]!.seen.session!.view();
    if (view.winner !== null) break;
    if (steps === 200) {
      const later = await tab('ben');
      await later.backend.resume(later.events);
      await settle();
      players[1] = later;
    }
    const seat = mover(view);
    const session = players[seat]!.seen.session!;
    const error = await session.send(bot.choose(session.view(), seat)!);
    assert.equal(error, null);
    most = Math.max(most, players.reduce((n, p) => n + landmarks(p.seen.session!.view()), 0));
  }
  assert.ok(players[1]!.seen.session!.view().winner !== null, 'the game did not finish');
  assert.ok(most > 0, 'nobody held a Landmark, so this shows nothing');
  assert.deepEqual(refused, []);
});

test('R8.8 on the self-hosted server: a whole game, live and after reconnecting', () => {
  const rooms = new Rooms();
  const { code, token } = rooms.create('Ann');
  const tokens = [token, rooms.join(code, 'Ben').token, rooms.join(code, 'Cal').token];
  const last: Snapshot[] = [];
  const check = (s: Snapshot) => { if (s.view) clean(s.view, s.seat, s.events); };
  tokens.forEach((t, seat) => rooms.watch(code, t, (s) => { last[seat] = s; check(s); }));
  rooms.start(code, token);
  const bot = simpleBot();
  let steps = 0;
  for (; last[0]!.view!.winner === null && steps < 4000; steps++) {
    const seat = mover(last[0]!.view!);
    assert.equal(rooms.act(code, tokens[seat], bot.choose(last[seat]!.view!, seat)), null);
    tokens.forEach((t) => check(rooms.snapshot(code, t)));
  }
  assert.ok(last[0]!.view!.winner !== null, 'the game did not finish');
});

test('R8.8 on one device: the point is counted only when its owner alone is looking', () => {
  const state = createGame({ players: 3, seed: 'points' });
  state.turn = { player: 0, number: 5, phase: 'main', dice: [2, 2], cardPlayed: false };
  state.players[0]!.cards = ['landmark'];
  state.players[1]!.cards = ['landmark'];
  const shown = (session: LocalSession, hide: boolean, covered: boolean) =>
    state.players.map((_, i) => pointsShown(session, session.view(), i, hide, covered));
  const shared = new LocalSession({ names: ['A', 'B', 'C'], hide: true, state }, () => true);
  assert.deepEqual(shown(shared, true, false), [1, 0, 0], 'the device is in the owner\'s hands');
  assert.deepEqual(shown(shared, true, true), [0, 0, 0], 'the device is being passed on');
  assert.deepEqual(shown(shared, false, false), [0, 0, 0], 'open hands: everybody is looking');
  const solo = new LocalSession({ names: ['A', 'B', 'C'], hide: false, difficulty: 'easy', state }, () => true);
  assert.deepEqual(shown(solo, false, false), [1, 0, 0], 'the others are AI');
});
