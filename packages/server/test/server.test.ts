import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { makeServer, visitorOf } from '../src/http.ts';
import { Rooms, type Snapshot } from '../src/rooms.ts';
import { legalActions, total } from '../../engine/src/index.ts';

test('a game over HTTP: join by code, private hands, turns enforced', async () => {
  const server = makeServer(new Rooms(), () => '<p>page</p>').listen(0);
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const post = async (path: string, data: object) =>
    (await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })).json() as Promise<any>;
  const snapshot = async (code: string, token: string): Promise<Snapshot> => {
    const abort = new AbortController();
    const res = await fetch(`${base}/api/rooms/${code}/events`, { headers: { authorization: `Bearer ${token}` }, signal: abort.signal });
    const { value } = await res.body!.getReader().read();
    abort.abort();
    return JSON.parse(new TextDecoder().decode(value).slice(6));
  };
  try {
    const host = await post('/api/rooms', { name: 'Ann' });
    assert.match(host.code, /^[A-Z2-9]{6}$/);
    assert.equal((await post(`/api/rooms/${host.code}/start`, { token: host.token })).error, 'needPlayers');
    const guest = await post(`/api/rooms/${host.code.toLowerCase()}/join`, { name: 'Ben' });
    assert.equal((await post(`/api/rooms/${host.code}/start`, { token: guest.token })).error, 'hostOnly');
    await post(`/api/rooms/${host.code}/start`, { token: host.token });
    assert.equal((await post(`/api/rooms/${host.code}/join`, { name: 'Cal' })).error, 'alreadyStarted');

    const tokens = [host.token, guest.token];
    for (let i = 0; i < 20; i++) {
      const s = await snapshot(host.code, tokens[0]);
      const turn = s.view!.turn;
      if (turn.phase === 'preRoll') break;
      const mine = await snapshot(host.code, tokens[turn.player]);
      const action = legalActions(mine.view!, turn.player)[0]!;
      assert.equal((await post(`/api/rooms/${host.code}/action`, { token: tokens[1 - turn.player], action })).error, 'notYourTurn');
      assert.equal((await post(`/api/rooms/${host.code}/action`, { token: tokens[turn.player], action })).error, null);
    }
    const ann = await snapshot(host.code, tokens[0]);
    assert.equal(ann.view!.turn.phase, 'preRoll');
    assert.equal(total(ann.view!.players[1]!.resources), 0, 'other hand is hidden');
    const ben = await snapshot(host.code, tokens[1]);
    assert.equal(ann.view!.players[1]!.handCount, total(ben.view!.players[1]!.resources));
    // A token in the URL is no longer a credential.
    assert.equal((await fetch(`${base}/api/rooms/${host.code}/events?token=${host.token}`)).status, 400);
    assert.equal((await fetch(`${base}/api/rooms/${host.code}/events`, { headers: { authorization: 'Bearer nope' } })).status, 400);
    assert.equal((await post(`/api/rooms/${host.code}/action`, { token: 'nope', action: {} })).error, 'notSeated');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Moves the clock without running timers, so only the code under test clears rooms. */
const clock = (t: TestContext) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  return (ms: number) => t.mock.timers.setTime(Date.now() + ms);
};
const exists = (rooms: Rooms, r: { code: string; token: string }) => {
  try { rooms.snapshot(r.code, r.token); return true; } catch { return false; }
};
/** A started game. In play: the first pieces are placed. Finished: someone has won. */
const started = (rooms: Rooms, visitor: string, stage: 'setup' | 'play' | 'finished' = 'play') => {
  const host = rooms.create('Ann', visitor);
  rooms.join(host.code, 'Ben');
  rooms.start(host.code, host.token);
  const { state } = (rooms as any).rooms.get(host.code);
  if (stage !== 'setup') state.turn.phase = 'main';
  if (stage === 'finished') state.winner = 0;
  return host;
};

test('a started game nobody is connected to survives its visitor creating more', (t) => {
  const wait = clock(t);
  const rooms = new Rooms();
  const games = [started(rooms, 'a'), started(rooms, 'a', 'setup')];
  wait(30 * MINUTE);
  const lobbies = Array.from({ length: 3 }, () => rooms.create('Ann', 'a'));
  for (let i = 0; i < 5; i++) {
    wait(6 * MINUTE);
    lobbies.push(rooms.create('Ann', 'a')); // each replaces the oldest lobby
    assert.deepEqual(lobbies.map((l) => exists(rooms, l)), lobbies.map((_, n) => n >= lobbies.length - 3));
    if (i < 4) assert.ok(games.every((g) => exists(rooms, g)));
  }
  assert.ok(exists(rooms, games[0]!));
});

test('one visitor keeps at most five games: started ones are never replaced', (t) => {
  const wait = clock(t);
  const rooms = new Rooms();
  const games = Array.from({ length: 5 }, () => started(rooms, 'a'));
  wait(23 * HOUR);
  assert.throws(() => rooms.create('Ann', 'a'), /tooManyGames/);
  assert.ok(games.every((g) => exists(rooms, g)));
  rooms.create('Ben', 'b'); // others are not affected
  wait(HOUR + 1);
  rooms.create('Ann', 'a'); // idle for a day: gone
  assert.ok(!games.some((g) => exists(rooms, g)));
});

test('a lobby makes way only after everyone has been away for a while', (t) => {
  const wait = clock(t);
  const rooms = new Rooms();
  const lobbies = Array.from({ length: 5 }, () => rooms.create('Ann', 'a'));
  const stops = lobbies.map((l) => rooms.watch(l.code, l.token, () => {}));
  wait(3 * HOUR);
  assert.throws(() => rooms.create('Ann', 'a'), /tooManyGames/);
  stops[2]!(); // the screen locks: neither replaced nor expired yet, however old the lobby is
  assert.throws(() => rooms.create('Ann', 'a'), /tooManyGames/);
  assert.ok(exists(rooms, lobbies[2]!));
  wait(6 * MINUTE);
  rooms.create('Ann', 'a');
  assert.deepEqual(lobbies.map((l) => exists(rooms, l)), [true, true, false, true, true]);
});

test('finished games make way before lobbies', (t) => {
  const wait = clock(t);
  const rooms = new Rooms();
  const lobby = rooms.create('Ann', 'a');
  wait(MINUTE);
  const done = started(rooms, 'a', 'finished');
  for (let i = 0; i < 3; i++) started(rooms, 'a');
  wait(6 * MINUTE);
  rooms.create('Ann', 'a');
  assert.ok(exists(rooms, lobby));
  assert.ok(!exists(rooms, done));
});

test('a full server gives up idle lobbies, never games being played', (t) => {
  const wait = clock(t);
  const rooms = new Rooms();
  const games = Array.from({ length: 199 }, (_, i) => started(rooms, `v${i}`));
  const lobby = rooms.create('Ann', 'x');
  assert.throws(() => rooms.create('Cal', 'y'), /serverFull/);
  wait(6 * MINUTE);
  const last = rooms.create('Cal', 'y');
  assert.ok(!exists(rooms, lobby));
  rooms.join(last.code, 'Dan');
  rooms.start(last.code, last.token);
  wait(30 * MINUTE);
  assert.throws(() => rooms.create('Eve', 'z'), /serverFull/);
  assert.ok([...games, last].every((g) => exists(rooms, g)));
});

test('idle rooms are cleared every hour without anyone creating a game', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.now() });
  const rooms = new Rooms();
  const lobby = rooms.create('Ann', 'a');
  const setup = started(rooms, 'a', 'setup');
  const watched = rooms.create('Ann', 'a');
  rooms.watch(watched.code, watched.token, () => {});
  const game = started(rooms, 'a');
  const hours = (n: number) => { for (let i = 0; i < n; i++) t.mock.timers.tick(HOUR); };
  hours(2);
  assert.deepEqual([lobby, setup, watched, game].map((r) => exists(rooms, r)), [false, false, true, true]);
  hours(23);
  assert.deepEqual([watched, game].map((r) => exists(rooms, r)), [true, false]);
});

test('after a restart players get time to reconnect', (t) => {
  const wait = clock(t);
  const dir = mkdtempSync(join(tmpdir(), 'harbor-isles-'));
  try {
    const file = join(dir, 'rooms.json');
    const before = new Rooms(file);
    const lobby = before.create('Ann', 'a');
    const game = started(before, 'a');
    before.create('Ann', 'b'); // saves the game as it is now
    wait(48 * HOUR);
    const after = new Rooms(file);
    after.create('Cal', 'c');
    assert.ok(exists(after, lobby) && exists(after, game));
    wait(2 * HOUR);
    after.create('Cal', 'c');
    assert.ok(!exists(after, lobby) && exists(after, game));
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('the forwarded address counts only when it comes from a proxy', () => {
  assert.equal(visitorOf('::ffff:172.18.0.1', '198.51.100.4'), '198.51.100.4');
  assert.equal(visitorOf('127.0.0.1', '1.1.1.1, 198.51.100.4'), '198.51.100.4');
  assert.equal(visitorOf('203.0.113.9', '198.51.100.4'), '203.0.113.9');
  assert.equal(visitorOf('192.168.1.20', undefined), '192.168.1.20');
});

test('a seat holds three live streams: one more closes its oldest', () => {
  const rooms = new Rooms();
  const { code, token } = rooms.create('Ann');
  const guest = rooms.join(code, 'Ben');
  const closed: number[] = [];
  const got = [0, 0, 0, 0, 0];
  const open = (i: number, t: string) => rooms.watch(code, t, () => { got[i]!++; }, () => closed.push(i));
  open(4, guest.token);
  for (let i = 0; i < 4; i++) open(i, token);
  assert.deepEqual(closed, [0]);
  rooms.start(code, token);
  assert.deepEqual(got, [1, 2, 2, 2, 2]);
});

test('online dice are not decided by the state before the roll', () => {
  const rooms = new Rooms();
  const host = rooms.create('Ann');
  const guest = rooms.join(host.code, 'Ben');
  rooms.start(host.code, host.token);
  const tokens = [host.token, guest.token];
  const view = (seat: number) => rooms.snapshot(host.code, tokens[seat]).view!;
  while (view(0).turn.phase !== 'preRoll') {
    const seat = view(0).turn.player;
    assert.equal(rooms.act(host.code, tokens[seat], legalActions(view(seat), seat)[0]), null);
  }
  // Roll from copies of one and the same position: fresh randomness gives differing results.
  const room = (rooms as any).rooms.get(host.code);
  const before = structuredClone(room.state);
  const seat = before.turn.player;
  const rolls = new Set<string>();
  for (let i = 0; i < 40; i++) {
    room.state = structuredClone(before);
    assert.equal(rooms.act(host.code, tokens[seat], { type: 'rollDice' }), null);
    rolls.add(String(room.state.turn.dice));
  }
  assert.ok(rolls.size > 1);
});

test('name and colour can change until the game starts', () => {
  const rooms = new Rooms();
  const ann = rooms.create('Ann');
  const { code } = ann;
  const seen = () => { const { names, colors } = rooms.snapshot(code, ann.token); return { names, colors }; };
  rooms.profile(code, ann.token, undefined, 1);
  const ben = rooms.join(code, 'Ben');
  assert.deepEqual(seen(), { names: ['Ann', 'Ben'], colors: [1, 0] }, 'the usual colour was taken');
  const updates: string[][] = [];
  const stop = rooms.watch(code, ann.token, (s) => updates.push(s.names));
  rooms.profile(code, ben.token, '  Benjamin the Great ', 3);
  assert.deepEqual(seen(), { names: ['Ann', 'Benjamin the G'], colors: [1, 3] });
  assert.equal(updates.length, 2, 'the others see it at once');
  stop();
  assert.throws(() => rooms.profile(code, ben.token, 'Bo', 1), /colorTaken/);
  assert.throws(() => rooms.profile(code, ben.token, ' ', 2), /needName/);
  for (const bad of [4, -1, 1.5, '2', null]) assert.throws(() => rooms.profile(code, ben.token, undefined, bad), /badRequest/);
  assert.throws(() => rooms.profile(code, 'nope', 'Eve', 2), /notSeated/);
  assert.deepEqual(seen(), { names: ['Ann', 'Benjamin the G'], colors: [1, 3] }, 'a refusal changes nothing');
  rooms.start(code, ann.token);
  assert.throws(() => rooms.profile(code, ben.token, 'Bo', 2), /alreadyStarted/);
  assert.deepEqual(rooms.snapshot(code, ben.token).colors, [1, 3]);
});
