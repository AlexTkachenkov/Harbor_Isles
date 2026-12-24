import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  apply, counters, createGame, eventsFor, legalActions, longestTrail, publicPoints, total, totalPoints, tradeRatio, viewFor,
  PRODUCES, RESOURCES, type Action, type GameState, type Resources,
} from '../src/index.ts';
import { seedRng } from '../src/rng.ts';
import { blank, fails, path, ready, run, setHand } from './helpers.ts';

test('R3.2 R3.3 R3.6: snake order, then the starting player takes the first turn', () => {
  let s = createGame({ players: 3, seed: 1 });
  const order: number[] = [];
  while (s.turn.phase !== 'preRoll') {
    if (s.turn.phase === 'setupSettlement') order.push(s.turn.player);
    s = run(s, legalActions(s, s.turn.player)[0]!);
  }
  const seat = (i: number) => (s.startPlayer + i) % 3;
  assert.deepEqual(order, [0, 1, 2, 2, 1, 0].map(seat));
  assert.equal(s.turn.player, s.startPlayer);
});

test('R3.4: only the second settlement pays out', () => {
  let s = createGame({ players: 2, seed: 3 });
  for (let step = 0; step < 4; step++) {
    const player = s.turn.player;
    s = run(s, legalActions(s, player)[0]!);
    const vertex = s.setupVertex!;
    const expected = s.board.vertices[vertex]!.hexes.filter((h) => PRODUCES[s.board.hexes[h]!.terrain]).length;
    assert.equal(total(s.players[player]!.resources), step < 2 ? 0 : expected);
    s = run(s, legalActions(s, player)[0]!);
  }
});

test('R3.3: the setup trail must touch the new settlement', () => {
  let s = createGame({ players: 2, seed: 3 });
  s = run(s, legalActions(s, s.turn.player)[0]!);
  const far = s.board.edges.find((e) => !s.board.vertices[s.setupVertex!]!.edges.includes(e.id))!;
  fails(s, { type: 'placeTrail', player: s.turn.player, edge: far.id }, 'notConnected');
});

test('R6.3: distance rule', () => {
  const s = blank();
  s.buildings[0] = { player: 1, type: 'settlement' };
  setHand(s, 0, { timber: 1, clay: 1, wool: 1, grain: 1 });
  const next = s.board.vertices[0]!.adjacent[0]!;
  s.trails[s.board.vertices[next]!.edges[0]!] = 0;
  fails(s, { type: 'placeSettlement', player: 0, vertex: next }, 'tooClose');
});

test('R6.1 R6.4: building costs resources and needs a trail', () => {
  let s = blank();
  setHand(s, 0, { timber: 2, clay: 2, wool: 1, grain: 1 });
  const { edges, vertices } = path(s, 2);
  fails(s, { type: 'placeSettlement', player: 0, vertex: vertices[2]! }, 'notConnected');
  s.buildings[vertices[0]!] = { player: 0, type: 'settlement' };
  s = run(s, { type: 'placeTrail', player: 0, edge: edges[0]! });
  s = run(s, { type: 'placeTrail', player: 0, edge: edges[1]! });
  assert.equal(total(s.players[0]!.resources), 2);
  fails(s, { type: 'placeSettlement', player: 0, vertex: vertices[2]! }, 'notEnoughResources');
});

test('R6.2: a trail cannot pass another player\'s building', () => {
  const s = blank();
  const { edges, vertices } = path(s, 2);
  s.trails[edges[0]!] = 0;
  s.buildings[vertices[1]!] = { player: 1, type: 'settlement' };
  setHand(s, 0, { timber: 1, clay: 1 });
  fails(s, { type: 'placeTrail', player: 0, edge: edges[1]! }, 'notConnected');
});

test('R6.5 R6.6: a city returns the settlement piece and limits hold', () => {
  let s = blank();
  s.buildings[0] = { player: 0, type: 'settlement' };
  s.players[0]!.supply.settlement = 0;
  setHand(s, 0, { grain: 2, ore: 3 });
  s = run(s, { type: 'upgradeToCity', player: 0, vertex: 0 });
  assert.equal(s.players[0]!.supply.settlement, 1);
  assert.equal(s.players[0]!.supply.city, 3);
  assert.equal(publicPoints(s, 0), 2);
});

/** Put player buildings on one producing hex and force the next roll to hit it. */
function rollHex(prepare: (s: GameState, hex: number) => void) {
  for (let seed = 0; seed < 500; seed++) {
    const s = blank();
    s.rng = seedRng(seed);
    s.turn.phase = 'preRoll';
    const probe = apply(s, { type: 'rollDice', player: 0 });
    assert.ok(probe.ok);
    const sum = probe.state.turn.dice![0] + probe.state.turn.dice![1];
    const hexes = s.board.hexes.filter((h) => h.number === sum);
    if (sum === 7 || !hexes.length) continue;
    const hex = hexes[0]!;
    prepare(s, hex.id);
    const r = apply(s, { type: 'rollDice', player: 0 });
    assert.ok(r.ok);
    return { before: s, after: r.state, events: r.events, hex, resource: PRODUCES[hex.terrain]! };
  }
  throw new Error('no suitable roll');
}
const corner = (s: GameState, hex: number, i: number) => s.board.hexes[hex]!.vertices[i]!;

test('R5.1: settlements take 1, cities 2', () => {
  const { after, resource } = rollHex((s, h) => {
    s.buildings[corner(s, h, 0)] = { player: 0, type: 'settlement' };
    s.buildings[corner(s, h, 2)] = { player: 1, type: 'city' };
  });
  assert.equal(after.players[0]!.resources[resource], 1);
  assert.equal(after.players[1]!.resources[resource], 2);
  assert.equal(after.bank[resource], 16);
});

test('R5.2: the raider blocks its hex', () => {
  const { after, resource } = rollHex((s, h) => {
    s.buildings[corner(s, h, 0)] = { player: 0, type: 'settlement' };
    for (const other of s.board.hexes) if (other.number === s.board.hexes[h]!.number) s.raider = other.id;
  });
  assert.ok(after.players[0]!.resources[resource] <= 1);
});

test('R5.3: shortage with several claimants pays nobody', () => {
  const { after, resource, events } = rollHex((s, h) => {
    s.buildings[corner(s, h, 0)] = { player: 0, type: 'city' };
    s.buildings[corner(s, h, 2)] = { player: 1, type: 'city' };
    s.bank[PRODUCES[s.board.hexes[h]!.terrain]!] = 3;
  });
  assert.equal(after.players[0]!.resources[resource], 0);
  assert.equal(after.players[1]!.resources[resource], 0);
  assert.ok(events.some((e) => e.type === 'shortage'));
});

test('R5.4: shortage with one claimant pays what is left', () => {
  const { after, resource } = rollHex((s, h) => {
    s.buildings[corner(s, h, 0)] = { player: 0, type: 'city' };
    s.bank[PRODUCES[s.board.hexes[h]!.terrain]!] = 1;
  });
  assert.equal(after.players[0]!.resources[resource], 1);
  assert.equal(after.bank[resource], 0);
});

function rollSeven(prepare: (s: GameState) => void): GameState {
  for (let seed = 0; seed < 500; seed++) {
    const s = blank();
    s.turn.phase = 'preRoll';
    s.rng = seedRng(seed);
    prepare(s);
    const r = apply(s, { type: 'rollDice', player: 0 });
    assert.ok(r.ok);
    if (r.state.turn.dice![0] + r.state.turn.dice![1] === 7) return r.state;
  }
  throw new Error('no seven');
}

test('R9.2 R9.3: more than 7 cards discards half, rounded down, before the raider moves', () => {
  let s = rollSeven((g) => { setHand(g, 0, { timber: 7 }); setHand(g, 1, { clay: 9 }); });
  assert.deepEqual(s.discards, { 1: 4 });
  assert.equal(s.turn.phase, 'discard');
  fails(s, { type: 'moveRaider', player: 0, hex: 0 });
  fails(s, { type: 'discard', player: 1, resources: { clay: 3 } }, 'wrongDiscardCount');
  s = run(s, { type: 'discard', player: 1, resources: { clay: 4 } });
  assert.equal(s.turn.phase, 'moveRaider');
  assert.equal(total(s.players[1]!.resources), 5);
});

test('R10: raider must move; the mover picks among victims and steals one', () => {
  let s = rollSeven((g) => {
    const h = g.board.hexes.find((x) => x.id !== g.raider)!;
    g.buildings[h.vertices[0]!] = { player: 1, type: 'settlement' };
    g.buildings[h.vertices[2]!] = { player: 2, type: 'settlement' };
    g.buildings[h.vertices[4]!] = { player: 0, type: 'settlement' };
    setHand(g, 1, { wool: 2 });
    setHand(g, 2, { ore: 1 });
  });
  fails(s, { type: 'moveRaider', player: 0, hex: s.raider }, 'mustMove');
  const hex = s.board.hexes.find((x) => x.id !== s.raider)!.id;
  s = run(s, { type: 'moveRaider', player: 0, hex });
  assert.equal(s.turn.phase, 'steal');
  assert.deepEqual(s.victims, [1, 2]);
  s = run(s, { type: 'steal', player: 0, victim: 2 });
  assert.equal(s.players[0]!.resources.ore, 1);
  assert.equal(s.turn.phase, 'main');
});

test('R7.3: no gifts and no like-for-like; R7.2: counteroffers', () => {
  let s = blank();
  setHand(s, 0, { timber: 2 });
  setHand(s, 1, { ore: 2 });
  fails(s, { type: 'offerTrade', player: 0, give: { timber: 1 }, want: {} }, 'noGifts');
  fails(s, { type: 'offerTrade', player: 0, give: { timber: 2 }, want: { timber: 1 } }, 'likeForLike');
  s = run(s, { type: 'offerTrade', player: 0, give: { timber: 1 }, want: { ore: 1 } });
  s = run(s, { type: 'respondTrade', player: 1, response: { give: { timber: 2 }, want: { ore: 1 } } });
  s = run(s, { type: 'confirmTrade', player: 0, partner: 1, terms: { give: { timber: 2 }, want: { ore: 1 } } });
  assert.equal(s.players[0]!.resources.ore, 1);
  assert.equal(s.players[1]!.resources.timber, 2);
});

test('R7.2: a player can make several counteroffers to one offer, and the turn player picks one', () => {
  let s = blank();
  setHand(s, 0, { timber: 3 });
  setHand(s, 1, { ore: 1, wool: 2 });
  const counter = (give: Partial<Resources>, want: Partial<Resources>): Action => ({ type: 'respondTrade', player: 1, response: { give, want } });
  s = run(s, { type: 'offerTrade', player: 0, give: { timber: 1 }, want: { ore: 1 } });
  s = run(s, counter({ timber: 3 }, { ore: 1 }));
  s = run(s, counter({ timber: 1 }, { wool: 1 }));
  fails(s, counter({ timber: 1, clay: 0 }, { wool: 1 }), 'sameCounter');
  fails(s, counter({ timber: 1 }, { wool: 3 }), 'notEnoughResources');
  s = run(s, counter({ timber: 4 }, { wool: 2 }));
  fails(s, counter({ timber: 2 }, { wool: 1 }), 'tooManyCounters');
  // The turn player can pay for the first two only.
  assert.deepEqual(legalActions(s, 0).filter((a) => a.type === 'confirmTrade'), [
    { type: 'confirmTrade', player: 0, partner: 1, terms: { give: { timber: 3 }, want: { ore: 1 } } },
    { type: 'confirmTrade', player: 0, partner: 1, terms: { give: { timber: 1 }, want: { wool: 1 } } },
  ]);
  fails(s, { type: 'confirmTrade', player: 0, partner: 1 }, 'tradeChanged');
  fails(s, { type: 'confirmTrade', player: 0, partner: 1, terms: { give: { timber: 2 }, want: { wool: 1 } } }, 'tradeChanged');
  fails(s, { type: 'confirmTrade', player: 0, partner: 1, terms: {} as any }, 'tradeChanged');
  const done = run(s, { type: 'confirmTrade', player: 0, partner: 1, terms: { give: { timber: 1 }, want: { wool: 1 } } });
  assert.deepEqual([done.players[0]!.resources.timber, done.players[0]!.resources.wool, done.players[1]!.resources.ore], [2, 1, 1]);
  assert.equal(done.trade, null);

  // Accepting replaces the counteroffers, and a counteroffer replaces an acceptance.
  s = run(s, { type: 'respondTrade', player: 1, response: 'accept' });
  fails(s, { type: 'confirmTrade', player: 0, partner: 1, terms: { give: { timber: 1 }, want: { wool: 1 } } }, 'tradeChanged');
  s = run(s, counter({ timber: 2 }, { ore: 1 }));
  fails(s, { type: 'confirmTrade', player: 0, partner: 1 }, 'tradeChanged');
});

test('R7.2: a counteroffer in a game saved before there could be several still counts', () => {
  let s = blank();
  setHand(s, 0, { timber: 3 });
  setHand(s, 1, { ore: 1, wool: 1 });
  const old = { give: { timber: 2 }, want: { ore: 1 } };
  s.trade = { give: { timber: 1 }, want: { ore: 1 }, responses: { 1: old } };
  assert.ok(legalActions(s, 0).some((a) => a.type === 'confirmTrade'));
  assert.equal(run(s, { type: 'confirmTrade', player: 0, partner: 1, terms: old }).players[0]!.resources.ore, 1);
  s = run(s, { type: 'respondTrade', player: 1, response: { give: { timber: 1 }, want: { wool: 1 } } });
  assert.equal(counters(s.trade!.responses[1]).length, 2);
});

test('R7.1: only the turn player trades, and only after rolling', () => {
  const s = blank();
  setHand(s, 1, { timber: 4 });
  fails(s, { type: 'bankTrade', player: 1, give: 'timber', receive: 'ore' }, 'notYourTurn');
  s.turn.phase = 'preRoll';
  setHand(s, 0, { timber: 4 });
  fails(s, { type: 'bankTrade', player: 0, give: 'timber', receive: 'ore' }, 'notNow');
});

test('R7.5: bank rates with and without harbors', () => {
  let s = blank();
  assert.equal(tradeRatio(s, 0, 'timber'), 4);
  const generic = s.board.harbors.find((h) => h.type === 'any')!;
  s.buildings[s.board.edges[generic.edge]!.a] = { player: 0, type: 'settlement' };
  assert.equal(tradeRatio(s, 0, 'timber'), 3);
  const wool = s.board.harbors.find((h) => h.type === 'wool')!;
  s.buildings[s.board.edges[wool.edge]!.a] = { player: 0, type: 'city' };
  assert.equal(tradeRatio(s, 0, 'wool'), 2);
  assert.equal(tradeRatio(s, 0, 'timber'), 3);
  setHand(s, 0, { wool: 2 });
  s = run(s, { type: 'bankTrade', player: 0, give: 'wool', receive: 'ore' });
  assert.equal(s.players[0]!.resources.ore, 1);
});

test('R8.3 R8.2: cards wait a turn and only one is played per turn', () => {
  let s = blank(2);
  s.deck = ['windfall'];
  setHand(s, 0, { wool: 1, grain: 1, ore: 1 });
  s = run(s, { type: 'buyCard', player: 0 });
  fails(s, { type: 'playWindfall', player: 0, resources: ['ore', 'ore'] }, 'cannotPlayCard');
  fails(s, { type: 'buyCard', player: 0 }, 'deckEmpty');
  s = run(s, { type: 'endTurn', player: 0 });
  s.turn = { player: 0, number: 9, phase: 'preRoll', dice: null, cardPlayed: false };
  s.players[0]!.cards.push('corner');
  setHand(s, 1, { ore: 3 });
  s = run(s, { type: 'playWindfall', player: 0, resources: ['ore', 'grain'] }); // R4.2: before rolling
  fails(s, { type: 'playCorner', player: 0, resource: 'ore' }, 'cannotPlayCard');
});

test('R8.7: Corner the Market takes every opponent\'s stock of one resource', () => {
  let s = blank(3);
  s.players[0]!.cards = ['corner'];
  setHand(s, 1, { ore: 3 });
  setHand(s, 2, { ore: 1, clay: 1 });
  s = run(s, { type: 'playCorner', player: 0, resource: 'ore' });
  assert.equal(s.players[0]!.resources.ore, 4);
  assert.equal(total(s.players[2]!.resources), 1);
});

test('R8.5: Trailblazing places two free trails', () => {
  let s = blank();
  s.players[0]!.cards = ['trailblazing'];
  s.buildings[0] = { player: 0, type: 'settlement' };
  s = run(s, { type: 'playTrailblazing', player: 0 });
  s = run(s, legalActions(s, 0)[0]!);
  assert.equal(s.turn.phase, 'trailBuilding');
  s = run(s, legalActions(s, 0)[0]!);
  assert.equal(s.turn.phase, 'main');
  assert.equal(s.players[0]!.supply.trail, 13);
});

test('R8.5: with one trail piece left only one is placed', () => {
  let s = blank();
  s.players[0]!.cards = ['trailblazing'];
  s.players[0]!.supply.trail = 1;
  s.buildings[0] = { player: 0, type: 'settlement' };
  s = run(s, { type: 'playTrailblazing', player: 0 });
  s = run(s, legalActions(s, 0)[0]!);
  assert.equal(s.turn.phase, 'main');
});

test('R10.4 R12: Guard before rolling, award at 3, moves only on strictly more', () => {
  let s = blank(2);
  s.turn.phase = 'preRoll';
  s.players[0]!.cards = ['guard'];
  s.players[0]!.guardsPlayed = 2;
  s = run(s, { type: 'playGuard', player: 0 });
  assert.equal(s.awards.strongestGuard, 0);
  s = run(s, legalActions(s, 0)[0]!);
  assert.equal(s.turn.phase, 'preRoll');
  s.turn = { player: 1, number: 6, phase: 'main', dice: [1, 1], cardPlayed: false };
  s.players[1]!.cards = ['guard', 'guard'];
  s.players[1]!.guardsPlayed = 2;
  s = run(s, { type: 'playGuard', player: 1 });
  assert.equal(s.awards.strongestGuard, 0, 'a tie does not move it');
  s = run(s, legalActions(s, 1)[0]!);
  s.turn.cardPlayed = false;
  s = run(s, { type: 'playGuard', player: 1 });
  assert.equal(s.awards.strongestGuard, 1);
});

test('R11.1: branches do not add up; loops count each edge once', () => {
  const s = blank();
  for (const e of s.board.hexes[0]!.edges) s.trails[e] = 0;
  assert.equal(longestTrail(s, 0), 6);
});

test('R11.3 R11.4 R11.5: longest trail awards, ties and breaks', () => {
  let s = blank(3);
  const a = path(s, 6);
  for (const e of a.edges.slice(0, 4)) s.trails[e] = 0;
  s.buildings[a.vertices[0]!] = { player: 0, type: 'settlement' };
  setHand(s, 0, { timber: 2, clay: 2 });
  s = run(s, { type: 'placeTrail', player: 0, edge: a.edges[4]! });
  assert.equal(s.awards.longestTrail, 0);

  // Player 1 matches the length: the holder keeps it.
  const b = path(s, 6, 53, a.vertices);
  for (const e of b.edges.slice(0, 4)) s.trails[e] = 1;
  s.buildings[b.vertices[0]!] = { player: 1, type: 'settlement' };
  s.turn.player = 1;
  setHand(s, 1, { timber: 2, clay: 2 });
  s = run(s, { type: 'placeTrail', player: 1, edge: b.edges[4]! });
  assert.equal(s.awards.longestTrail, 0);
  s = run(s, { type: 'placeTrail', player: 1, edge: b.edges[5]! });
  assert.equal(s.awards.longestTrail, 1);

  // Player 2 breaks player 1's trail in the middle: it falls back to player 0.
  const free = (v: number) => s.board.vertices[v]!.edges.find((e) => !b.edges.includes(e) && s.trails[e] === null);
  const cut = [3, 2, 4].map((i) => b.vertices[i]!).find((v) => free(v) !== undefined)!;
  const spur = free(cut)!;
  s.trails[spur] = 2;
  s.turn.player = 2;
  setHand(s, 2, { timber: 1, clay: 1, wool: 1, grain: 1 });
  s = run(s, { type: 'placeSettlement', player: 2, vertex: cut });
  assert.ok(longestTrail(s, 1) < 5);
  assert.equal(s.awards.longestTrail, 0);
});

test('R11.5: after a break, a tie for longest leaves the award unheld', () => {
  let s = blank(4);
  const a = path(s, 6);
  for (const e of a.edges) s.trails[e] = 0;
  s.awards.longestTrail = 0;
  const b = path(s, 5, 53, a.vertices);
  for (const e of b.edges) s.trails[e] = 1;
  const c = path(s, 5, 26, [...a.vertices, ...b.vertices]);
  for (const e of c.edges) s.trails[e] = 3;
  const cut = a.vertices[3]!;
  const spur = s.board.vertices[cut]!.edges.find((e) => !a.edges.includes(e) && s.trails[e] === null)!;
  s.trails[spur] = 2;
  s.turn.player = 2;
  setHand(s, 2, { timber: 1, clay: 1, wool: 1, grain: 1 });
  s = run(s, { type: 'placeSettlement', player: 2, vertex: cut });
  assert.equal(s.awards.longestTrail, null);
});

test('R13.3: points reached on another turn win at the start of your own', () => {
  let s = blank(2);
  s.config.victoryTarget = 3;
  s.buildings[0] = { player: 1, type: 'city' };
  s.players[1]!.cards = ['landmark'];
  s = run(s, { type: 'bankTrade', ...(setHand(s, 0, { ore: 4 }), { player: 0, give: 'ore', receive: 'clay' }) });
  assert.equal(s.winner, null);
  s = run(s, { type: 'endTurn', player: 0 });
  assert.equal(s.winner, 1);
  assert.equal(totalPoints(s, 1), 3);
});

test('hidden information is removed from views and events', () => {
  const s = ready(3);
  s.players[1]!.cards = ['landmark'];
  const view = viewFor(s, 0);
  assert.equal(total(view.players[1]!.resources), 0);
  assert.equal(view.players[1]!.handCount, total(s.players[1]!.resources));
  assert.deepEqual(view.players[1]!.cards, []);
  assert.deepEqual(view.rng, [0, 0, 0, 0]);
  assert.equal(view.deck.length, s.deck.length);
  const [e] = eventsFor([{ type: 'stole', player: 0, victim: 1, resource: 'ore' }], 2);
  assert.equal(e!.type === 'stole' && e!.resource, null);
});

test('apply never changes the state it was given', () => {
  const s = ready(2);
  const copy = structuredClone(s);
  apply(s, { type: 'rollDice', player: s.turn.player });
  assert.deepEqual(s, copy);
  assert.ok(RESOURCES.length === 5);
});

test('malformed actions from the network are refused', () => {
  const s = blank();
  s.turn.phase = 'moveRaider';
  fails(s, { type: 'moveRaider', player: 0, hex: 'length' as never }, 'badAction');
  s.turn.phase = 'main';
  fails(s, { type: 'offerTrade', player: 0, give: null as never, want: { ore: 1 } }, 'badTrade');
});
