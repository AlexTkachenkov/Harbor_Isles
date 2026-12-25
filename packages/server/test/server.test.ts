import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { makeServer, visitorOf } from '../src/http.ts';
import { Rooms, type Snapshot } from '../src/rooms.ts';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('saved rooms hold no token; hashes and bad tokens are refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rooms-'));
  const file = join(dir, 'rooms.json');
  try {
    const rooms = new Rooms(file);
    const host = rooms.create('Ann');
    const guest = rooms.join(host.code, 'Ben');
    const saved = readFileSync(file, 'utf8');
    assert.ok(!saved.includes(host.token) && !saved.includes(guest.token));
    const hash = (JSON.parse(saved)[0].members[0] as { tokenHash: string }).tokenHash;
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.equal(rooms.snapshot(host.code, host.token).seat, 0);
    for (const bad of [hash, '', 'x', null, undefined, 5, {}, [host.token], 'a'.repeat(1_000_000)])
      assert.throws(() => rooms.snapshot(host.code, bad), /notSeated/);
    // A restart still seats both, and the file never shows a token or an error a token.
    const again = new Rooms(file);
    assert.equal(again.snapshot(host.code, guest.token).seat, 1);
    assert.ok(!JSON.stringify(again.snapshot(host.code, host.token)).includes(hash));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a file with plain tokens still seats its players and is rewritten without them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rooms-'));
  const file = join(dir, 'rooms.json');
  try {
    const old = [{ code: 'ABCDEF', owner: 'o', touched: Date.now(), state: null,
      members: [{ name: 'Ann', token: 'plain-token-one', color: 0 }, { name: 'Ben', token: 'plain-token-two', color: 1 }] }];
    writeFileSync(file, JSON.stringify(old));
    const rooms = new Rooms(file); // no move yet: the file is already clean
    const saved = readFileSync(file, 'utf8');
    assert.ok(!saved.includes('plain-token'));
    assert.equal(rooms.snapshot('ABCDEF', 'plain-token-two').seat, 1);
    assert.throws(() => rooms.snapshot('ABCDEF', 'nope'), /notSeated/);
    // The new file is not taken for an old one: a stored hash is not hashed again.
    const reread = new Rooms(file);
    assert.equal(reread.snapshot('ABCDEF', 'plain-token-one').seat, 0);
    assert.equal(readFileSync(file, 'utf8'), saved);
    // An older version comparing `token` finds nothing any request can send.
    const member = JSON.parse(saved)[0].members[0];
    for (const sent of [undefined, null, '', {}]) assert.notEqual(member.token, sent);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
