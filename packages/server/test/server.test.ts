import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('one visitor keeps at most five games', () => {
  const rooms = new Rooms();
  const made = Array.from({ length: 5 }, () => rooms.create('Ann', '203.0.113.7'));
  const stop = made.slice(1).map((r) => rooms.watch(r.code, r.token, () => {}));
  const sixth = rooms.create('Ann', '203.0.113.7'); // replaces the one nobody is connected to
  assert.throws(() => rooms.snapshot(made[0]!.code, made[0]!.token), /noRoom/);
  stop.push(rooms.watch(sixth.code, sixth.token, () => {}));
  assert.throws(() => rooms.create('Ann', '203.0.113.7'), /tooManyGames/);
  rooms.create('Ben', '203.0.113.8');
  stop.forEach((s) => s());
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

test('names are cleaned when they come in', () => {
  const rooms = new Rooms();
  const { code, token } = rooms.create('\u202EA\u200Bnn\u0007');
  rooms.join(code, 'בן');
  assert.deepEqual(rooms.snapshot(code, token).names, ['Ann', 'בן']);
  assert.throws(() => rooms.join(code, '\u200B\u2066'), /needName/);
  assert.throws(() => rooms.join(code, { toString: 1 }), /needName/);
});

test('nothing about a visitor\u2019s address is saved, and old files are cleaned', () => {
  const folder = mkdtempSync(join(tmpdir(), 'harbor-'));
  const file = join(folder, 'rooms.json');
  const saved = () => JSON.parse(readFileSync(file, 'utf8')) as any[];
  try {
    const rooms = new Rooms(file);
    const { code, token } = rooms.create('Ann', '203.0.113.7');
    assert.deepEqual(Object.keys(saved()[0]).sort(), ['code', 'members', 'state', 'touched']);
    // The same address gives another hash in another run.
    const owner = (r: Rooms) => [...(r as any).rooms.values()].at(-1).owner as string;
    const other = new Rooms();
    other.create('Ann', '203.0.113.7');
    assert.notEqual(owner(rooms), owner(other));

    // A file from before: with an address hash, an uncleaned name and a lobby long past its time.
    const now = Date.now();
    writeFileSync(file, JSON.stringify([
      { ...saved()[0], members: [{ name: '\u202EAnn', token }], owner: '0123456789abcdef' },
      { code: 'OLDOLD', members: [{ name: 'Ben', token: 'x' }], state: null, touched: now - 2 * 60 * 60 * 1000, owner: '0123456789abcdef' },
    ]));
    const after = new Rooms(file);
    assert.ok(!readFileSync(file, 'utf8').includes('0123456789abcdef'));
    assert.deepEqual(saved().map((r) => r.code), [code]);
    assert.deepEqual(after.snapshot(code, token).names, ['Ann'], 'the seat is still theirs');
    // Games from before a restart belong to nobody, so they count towards no visitor's limit.
    for (let i = 0; i < 5; i++) after.create('Ann', '203.0.113.7');
    assert.ok(after.snapshot(code, token));
  } finally { rmSync(folder, { recursive: true }); }
});

test('a sweep takes games past their time out of the file', () => {
  const folder = mkdtempSync(join(tmpdir(), 'harbor-'));
  const file = join(folder, 'rooms.json');
  try {
    const rooms = new Rooms(file);
    const { code } = rooms.create('Ann');
    rooms.sweep();
    assert.ok(readFileSync(file, 'utf8').includes('Ann'));
    (rooms as any).rooms.get(code).touched -= 2 * 60 * 60 * 1000;
    rooms.sweep();
    assert.equal(readFileSync(file, 'utf8'), '[]');
  } finally { rmSync(folder, { recursive: true }); }
});

test('a file that cannot be read is not written over at the start', () => {
  const folder = mkdtempSync(join(tmpdir(), 'harbor-'));
  const file = join(folder, 'rooms.json');
  try {
    writeFileSync(file, 'broken');
    new Rooms(file);
    assert.equal(readFileSync(file, 'utf8'), 'broken');
  } finally { rmSync(folder, { recursive: true }); }
});
