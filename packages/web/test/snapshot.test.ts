import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, createGame, eventsFor, legalActions, viewFor } from '../../engine/src/index.ts';
import { readSnapshot } from '../src/online/snapshot.ts';

const names = ['Ann <3', 'בן', 'O\'Neil & "co"', 'Dee'];

test('views written by the game are accepted, whatever the players are called', () => {
  let state = createGame({ players: 4, seed: 'snapshot' });
  let pick = 7;
  for (let i = 0; i < 1500 && state.winner === null; i++) {
    const seat = state.turn.phase === 'discard' ? Number(Object.keys(state.discards)[0]) : state.turn.player;
    const legal = legalActions(state, seat);
    if (!legal.length) break;
    const result = apply(state, legal[(pick = (pick * 31 + 11) % 1009) % legal.length]!);
    assert.ok(result.ok);
    state = result.state;
    for (let viewer = 0; viewer < 4; viewer++) {
      const text: string = JSON.stringify({ seq: i, seat: viewer, names, view: viewFor(state, viewer), events: eventsFor(result.events, viewer) });
      assert.deepEqual(readSnapshot(text), JSON.parse(text));
    }
  }
});

test('names the host\u2019s browser did not clean are cleaned', () => {
  const view = viewFor(createGame({ players: 2, seed: 'x' }), 1);
  const text = JSON.stringify({ seq: 1, seat: 1, names: ['\u202EAnn\u200B', '\u2066'], view, events: [] });
  assert.deepEqual(readSnapshot(text)!.names, ['Ann', '#2']);
});

test('a view carrying markup is refused', () => {
  const view = viewFor(createGame({ players: 2, seed: 'x' }), 1) as any;
  const snapshot = (change: (v: any) => void) => {
    const copy = structuredClone(view);
    change(copy);
    return JSON.stringify({ seq: 1, seat: 1, names: ['Ann', 'Ben'], view: copy, events: [] });
  };
  const tag = '<img src=x onerror=alert(1)>';
  assert.ok(readSnapshot(snapshot(() => {})));
  assert.equal(readSnapshot(snapshot((v) => (v.players[0].guardsPlayed = tag))), null);
  assert.equal(readSnapshot(snapshot((v) => (v.players[1].resources.timber = tag))), null);
  assert.equal(readSnapshot(snapshot((v) => (v.victims = ['"><script>']))), null);
  assert.equal(readSnapshot(snapshot((v) => (v.discards = { [tag]: 1 }))), null);
  assert.equal(readSnapshot('{"names":[{}]}'), null);
  assert.equal(readSnapshot('not json'), null);
});

test('a counter offer with smuggled text does not spoil the others\u2019 views', () => {
  let state = createGame({ players: 3, seed: 'counter' });
  while (state.turn.phase !== 'preRoll') state = (apply(state, legalActions(state, state.turn.player)[0]!) as any).state;
  state.turn.phase = 'main';
  state.trade = { give: { timber: 1 }, want: { ore: 1 }, responses: {} };
  const responder = (state.turn.player + 1) % 3;
  state.players[responder]!.resources.grain = 1;
  const smuggled = { give: { timber: 1 }, want: { grain: 1 }, note: '<img src=x>' };
  const result = apply(state, { type: 'respondTrade', player: responder, response: smuggled });
  assert.ok(result.ok);
  for (let viewer = 0; viewer < 3; viewer++)
    assert.ok(readSnapshot(JSON.stringify({ seq: 1, seat: viewer, names, view: viewFor(result.state, viewer), events: eventsFor(result.events, viewer) })));
});
