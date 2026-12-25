/** Online play and two linked phones as the page's own code does them, on the local emulators (see rules.test.ts). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { getApp } from 'firebase/app';
import { connectDatabaseEmulator, getDatabase, goOffline, goOnline } from 'firebase/database';
import type { Lobby, OnlineBackend, RoomEvents } from '../src/online/backend.ts';
import type { Session } from '../src/session/session.ts';
import type { Link } from '../src/stereo/duo-protocol.ts';

registerHooks({
  resolve: (name, context, next) =>
    next(/^firebase\/(app|auth)$/.test(name) && context.parentURL?.includes('/src/') ? new URL('./tabs.ts', import.meta.url).href : name, context),
});
Object.assign(globalThis, { HARBOR_EMULATOR: true, sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });

let tabs = 0;
const load = (file: string) => import(`../src/${file}?tab=${tabs++}`);
async function until(done: () => unknown, what: string) {
  for (let i = 0; !done(); i++) {
    assert.ok(i < 250, what);
    await new Promise((next) => setTimeout(next, 20));
  }
}

test('a lobby and a game, with the host away for a while', async () => {
  const player = async () => {
    const number = tabs;
    const { backend } = (await load('online/firebase.ts')) as { backend: OnlineBackend };
    const seen = { lobby: null as Lobby | null, session: null as Session | null };
    const events: RoomEvents = { lobby: (l) => { seen.lobby = l; }, session: (s) => { seen.session = s; }, gone: () => {} };
    return { backend, events, seen, db: getDatabase(getApp(`tab${number}`)) };
  };
  const ann = await player(), ben = await player();
  const host = await ann.backend.create('Ann', ann.events);
  await until(() => ann.seen.lobby, 'the lobby');
  const guest = await ben.backend.join(ann.seen.lobby!.code, 'Ben', ben.events);
  await until(() => ann.seen.lobby!.names.length === 2, 'Ben is in');
  for (const color of [3, 2, 3]) await guest.change({ color });
  await guest.change({ name: 'Benny' });
  await until(() => ann.seen.lobby!.names[1] === 'Benny' && ann.seen.lobby!.colors[1] === 3, 'the changes');
  await host.start();
  await until(() => ben.seen.session, 'the game');

  const [a, b] = [ann.seen.session!, ben.seen.session!];
  const step = async () => {
    const turn = a.view().turn.player;
    await until(() => b.view().turn.player === turn && JSON.stringify(b.view().buildings) === JSON.stringify(a.view().buildings), 'the same board');
    const mover = turn ? b : a;
    assert.equal(await mover.send(mover.legal()[0]!), null);
  };
  // The whole setup: a settlement and a road, twice each.
  for (let i = 0; i < 8; i++) {
    if (a.view().turn.player === 1) break;
    await step();
  }
  await until(() => b.view().turn.player === 1, "Ben's turn");
  goOffline(ann.db);
  const [first, other] = b.legal();
  const waiting = b.send(first!);
  await new Promise((done) => setTimeout(done, 200));
  assert.equal(await b.send(other!), 'hostAway');
  goOnline(ann.db);
  assert.equal(await waiting, null, 'the move that waited');
  for (let i = 0; i < 5; i++) await step();
  host.leave();
});

test('two linked phones: presses arrive once and in order', async () => {
  const phone = async () => {
    const number = tabs;
    const { link } = (await load('stereo/duo-link.ts')) as { link: Link };
    const app = getApp(`tab${number}`);
    connectAuthEmulator(getAuth(app), 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(getDatabase(app), '127.0.0.1', 9000);
    return link;
  };
  const got: string[] = [], heard: string[] = [];
  const first = await (await phone()).host({ joined: () => {}, left: () => {}, tap: (text) => got.push(text) });
  first.settings('{"side":1}');
  const second = await (await phone()).mirror(first.code, { screen: () => {}, settings: (text) => heard.push(text), ended: () => {} });
  await until(() => heard.length, 'the settings');
  const presses = Array.from({ length: 12 }, (_, i) => JSON.stringify({ do: 'press', act: 'x', arg: String(i), on: '' }));
  presses.forEach(second.tap);
  await until(() => got.length >= presses.length, 'the presses');
  assert.deepEqual(got, presses);
  first.close();
});
