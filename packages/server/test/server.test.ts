import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { makeServer } from '../src/http.ts';
import { Rooms, type Snapshot } from '../src/rooms.ts';
import { legalActions, total } from '../../engine/src/index.ts';

test('a game over HTTP: join by code, private hands, turns enforced', async () => {
  const server = makeServer(new Rooms(), () => '<p>page</p>').listen(0);
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const post = async (path: string, data: object) =>
    (await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })).json() as Promise<any>;
  const snapshot = async (code: string, token: string): Promise<Snapshot> => {
    const abort = new AbortController();
    const res = await fetch(`${base}/api/rooms/${code}/events?token=${token}`, { signal: abort.signal });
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
    assert.ok(ann.view!.players[1]!.handCount! > 0);
    assert.equal((await post(`/api/rooms/${host.code}/action`, { token: 'nope', action: {} })).error, 'notSeated');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
