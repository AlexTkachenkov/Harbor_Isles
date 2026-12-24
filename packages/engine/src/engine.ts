import { makeBoard } from './board.ts';
import {
  BANK_PER_RESOURCE, BASE_SCENARIO, COSTS, DECK, HAND_LIMIT, MAX_COUNTERS, MIN_LONGEST_TRAIL, MIN_STRONGEST_GUARD,
  PIECES, PRODUCES, VICTORY_TARGET, type Buildable,
} from './data.ts';
import { longestTrail } from './longest.ts';
import { randomInt, seedRng, shuffle, type RngState } from './rng.ts';
import {
  canAfford, canPlay, citySpots, counters, has, isOpenVertex, sameTerms, settlementSpots, stealCandidates, total,
  totalPoints, trailSpots, tradeRatio,
} from './rules.ts';
import {
  RESOURCES, type Action, type ApplyResult, type Card, type GameEvent, type GameState,
  type PlayerId, type Resource, type Resources, type TradeTerms,
} from './types.ts';

export const emptyResources = (): Resources => ({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 0 });

export interface GameOptions { players: number; seed: number | string | RngState; victoryTarget?: number }

export function createGame({ players, seed, victoryTarget = VICTORY_TARGET }: GameOptions): GameState {
  if (!Number.isInteger(players) || players < 2 || players > 4) throw new Error('This version seats 2 to 4 players');
  const rng = seedRng(seed);
  const board = makeBoard(BASE_SCENARIO, rng);
  const deck = shuffle(rng, (Object.entries(DECK) as [Card, number][]).flatMap(([c, n]) => Array<Card>(n).fill(c)));
  const startPlayer = randomInt(rng, players);
  const bank = emptyResources();
  for (const r of RESOURCES) bank[r] = BANK_PER_RESOURCE;
  return {
    version: 1,
    config: { players, victoryTarget },
    board,
    raider: board.hexes.find((h) => h.terrain === 'wasteland')!.id,
    buildings: board.vertices.map(() => null),
    trails: board.edges.map(() => null),
    players: Array.from({ length: players }, () => ({
      resources: emptyResources(), cards: [], newCards: [], guardsPlayed: 0, supply: { ...PIECES },
    })),
    bank, deck,
    turn: { player: startPlayer, number: 0, phase: 'setupSettlement', dice: null, cardPlayed: false },
    startPlayer, setupStep: 0, setupVertex: null, returnPhase: 'main', freeTrails: 0,
    discards: {}, victims: [], trade: null,
    awards: { longestTrail: null, strongestGuard: null },
    rng, winner: null,
  };
}

class Illegal extends Error {}
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Illegal(message);
}

/** The single way the game changes. Pure: the input state is never modified. */
export function apply(input: GameState, action: Action): ApplyResult {
  const state = structuredClone(input);
  const events: GameEvent[] = [];
  try {
    step(state, action, events);
  } catch (e) {
    if (e instanceof Illegal) return { ok: false, error: e.message };
    throw e;
  }
  checkWinner(state, events);
  return { ok: true, state, events };
}

/** Move resources between a player and the bank. */
function give(state: GameState, player: PlayerId, resource: Resource, amount: number) {
  state.players[player]!.resources[resource] += amount;
  state.bank[resource] -= amount;
}
function pay(state: GameState, player: PlayerId, item: Buildable) {
  check(canAfford(state, player, item), 'notEnoughResources');
  for (const r of RESOURCES) give(state, player, r, -(COSTS[item][r] ?? 0));
}
function validCounts(r: Partial<Resources>): boolean {
  return typeof r === 'object' && r !== null && Object.entries(r).every(([k, n]) => (RESOURCES as readonly string[]).includes(k) && Number.isInteger(n) && n! >= 0);
}
/** No gifts and no like-for-like (R7.3). */
function checkTerms(terms: TradeTerms) {
  check(validCounts(terms.give) && validCounts(terms.want), 'badTrade');
  check(total(terms.give) > 0 && total(terms.want) > 0, 'noGifts');
  check(RESOURCES.every((r) => !(terms.give[r] && terms.want[r])), 'likeForLike');
}

function step(s: GameState, a: Action, events: GameEvent[]) {
  const t = s.turn;
  // Actions may come from the network, so board and seat references must be whole numbers.
  for (const key of ['player', 'vertex', 'edge', 'hex', 'victim', 'partner'] as const)
    if (key in a) check(Number.isInteger((a as unknown as Record<string, unknown>)[key]), 'badAction');
  const p = s.players[a.player];
  check(p, 'unknownPlayer');
  check(t.phase !== 'gameOver', 'gameIsOver');

  if (a.type === 'discard') return discard(s, a.player, a.resources, events);
  if (a.type === 'respondTrade') {
    check(s.trade && a.player !== t.player && t.phase === 'main', 'noTradeOpen');
    if (a.response === 'accept') check(has(p.resources, s.trade.want), 'notEnoughResources');
    if (a.response === 'accept' || a.response === 'decline') s.trade.responses[a.player] = a.response;
    else {
      check(typeof a.response === 'object' && a.response !== null, 'badTrade');
      // Keep only the terms: whatever else a player sent must not reach the others' screens.
      const terms: TradeTerms = { give: a.response.give, want: a.response.want };
      checkTerms(terms);
      check(has(p.resources, terms.want), 'notEnoughResources');
      const before = counters(s.trade.responses[a.player]);
      check(!before.some((c) => sameTerms(c, terms)), 'sameCounter');
      check(before.length < MAX_COUNTERS, 'tooManyCounters');
      s.trade.responses[a.player] = [...before, terms];
    }
    events.push({ type: 'tradeResponded', player: a.player, response: typeof a.response === 'string' ? a.response : 'counter' });
    return;
  }

  check(a.player === t.player, 'notYourTurn');
  const inMain = () => check(t.phase === 'main', 'notNow');

  switch (a.type) {
    case 'rollDice': {
      check(t.phase === 'preRoll', 'notNow');
      t.dice = [1 + randomInt(s.rng, 6), 1 + randomInt(s.rng, 6)];
      events.push({ type: 'diceRolled', player: a.player, dice: t.dice });
      const sum = t.dice[0] + t.dice[1];
      if (sum !== 7) {
        produce(s, sum, events);
        t.phase = 'main';
        return;
      }
      s.returnPhase = 'main';
      s.discards = {};
      s.players.forEach((pl, i) => {
        const n = total(pl.resources);
        if (n > HAND_LIMIT) s.discards[i] = Math.floor(n / 2);
      });
      const due = Object.keys(s.discards).map(Number);
      if (due.length) {
        t.phase = 'discard';
        events.push({ type: 'discardRequired', players: due });
      } else t.phase = 'moveRaider';
      return;
    }
    case 'placeSettlement': {
      const v = a.vertex;
      check(s.board.vertices[v], 'badSpot');
      check(isOpenVertex(s, v), 'tooClose');
      if (t.phase === 'setupSettlement') {
        s.setupVertex = v;
        t.phase = 'setupTrail';
      } else {
        inMain();
        check(settlementSpots(s, a.player).includes(v), 'notConnected');
        check(p.supply.settlement > 0, 'noPieces');
        pay(s, a.player, 'settlement');
        s.trade = null;
      }
      p.supply.settlement--;
      s.buildings[v] = { player: a.player, type: 'settlement' };
      events.push({ type: 'settlementBuilt', player: a.player, vertex: v });
      // Second setup settlement pays out at once (R3.4).
      if (s.setupStep >= s.config.players && s.setupStep < s.config.players * 2) {
        const gains: { hex: number; resource: Resource }[] = [];
        for (const h of s.board.vertices[v]!.hexes) {
          const resource = PRODUCES[s.board.hexes[h]!.terrain];
          if (resource && s.bank[resource] > 0) {
            give(s, a.player, resource, 1);
            gains.push({ hex: h, resource });
          }
        }
        events.push({ type: 'setupResources', player: a.player, gains });
      }
      updateLongestTrail(s, events);
      return;
    }
    case 'placeTrail': {
      const e = a.edge;
      check(s.board.edges[e] && s.trails[e] === null, 'badSpot');
      check(p.supply.trail > 0, 'noPieces');
      const free = t.phase !== 'main';
      if (t.phase === 'setupTrail') {
        check(s.board.vertices[s.setupVertex!]!.edges.includes(e), 'notConnected');
      } else {
        check(t.phase === 'main' || t.phase === 'trailBuilding', 'notNow');
        check(trailSpots(s, a.player).includes(e), 'notConnected');
        if (t.phase === 'main') {
          pay(s, a.player, 'trail');
          s.trade = null;
        }
      }
      p.supply.trail--;
      s.trails[e] = a.player;
      events.push({ type: 'trailBuilt', player: a.player, edge: e, free });
      updateLongestTrail(s, events);
      if (t.phase === 'setupTrail') advanceSetup(s, events);
      else if (t.phase === 'trailBuilding') {
        s.freeTrails--;
        if (s.freeTrails <= 0 || p.supply.trail === 0 || trailSpots(s, a.player).length === 0) {
          s.freeTrails = 0;
          t.phase = s.returnPhase;
        }
      }
      return;
    }
    case 'upgradeToCity': {
      inMain();
      check(citySpots(s, a.player).includes(a.vertex), 'badSpot');
      check(p.supply.city > 0, 'noPieces');
      pay(s, a.player, 'city');
      p.supply.city--;
      p.supply.settlement++;
      s.buildings[a.vertex] = { player: a.player, type: 'city' };
      s.trade = null;
      events.push({ type: 'cityBuilt', player: a.player, vertex: a.vertex });
      return;
    }
    case 'buyCard': {
      inMain();
      check(s.deck.length > 0, 'deckEmpty');
      pay(s, a.player, 'card');
      const card = s.deck.pop()!;
      // Landmarks count at once (R8.8); other cards wait a turn (R8.3).
      (card === 'landmark' ? p.cards : p.newCards).push(card);
      s.trade = null;
      events.push({ type: 'cardBought', player: a.player, card });
      return;
    }
    case 'playGuard':
    case 'playTrailblazing':
    case 'playWindfall':
    case 'playCorner': {
      const card = ({ playGuard: 'guard', playTrailblazing: 'trailblazing', playWindfall: 'windfall', playCorner: 'corner' } as const)[a.type];
      check(canPlay(s, a.player, card), 'cannotPlayCard');
      const from = t.phase as 'preRoll' | 'main';
      p.cards.splice(p.cards.indexOf(card), 1);
      t.cardPlayed = true;
      s.trade = null;
      events.push({ type: 'cardPlayed', player: a.player, card });
      if (a.type === 'playGuard') {
        p.guardsPlayed++;
        updateStrongestGuard(s, a.player, events);
        s.returnPhase = from;
        t.phase = 'moveRaider';
      } else if (a.type === 'playTrailblazing') {
        check(p.supply.trail > 0 && trailSpots(s, a.player).length > 0, 'noPieces');
        s.freeTrails = Math.min(2, p.supply.trail);
        s.returnPhase = from;
        t.phase = 'trailBuilding';
      } else if (a.type === 'playWindfall') {
        check(Array.isArray(a.resources) && a.resources.length === Math.min(2, total(s.bank)), 'pickTwo');
        for (const r of a.resources) {
          check(RESOURCES.includes(r) && s.bank[r] > 0, 'bankEmpty');
          give(s, a.player, r, 1);
        }
        events.push({ type: 'windfallTaken', player: a.player, resources: a.resources });
      } else {
        const r = a.resource;
        check(RESOURCES.includes(r), 'badTrade');
        const taken: { from: PlayerId; amount: number }[] = [];
        s.players.forEach((other, i) => {
          const amount = other.resources[r];
          if (i === a.player || !amount) return;
          other.resources[r] = 0;
          p.resources[r] += amount;
          taken.push({ from: i, amount });
        });
        events.push({ type: 'cornerTaken', player: a.player, resource: r, taken });
      }
      return;
    }
    case 'moveRaider': {
      check(t.phase === 'moveRaider', 'notNow');
      check(s.board.hexes[a.hex] && a.hex !== s.raider, 'mustMove');
      events.push({ type: 'raiderMoved', player: a.player, from: s.raider, to: a.hex });
      s.raider = a.hex;
      const victims = stealCandidates(s, a.player, a.hex);
      if (victims.length > 1) {
        s.victims = victims;
        t.phase = 'steal';
        return;
      }
      if (victims.length === 1) steal(s, a.player, victims[0]!, events);
      t.phase = s.returnPhase;
      return;
    }
    case 'steal': {
      check(t.phase === 'steal' && s.victims.includes(a.victim), 'notNow');
      steal(s, a.player, a.victim, events);
      s.victims = [];
      t.phase = s.returnPhase;
      return;
    }
    case 'bankTrade': {
      inMain();
      check(RESOURCES.includes(a.give) && RESOURCES.includes(a.receive), 'badTrade');
      check(a.give !== a.receive, 'likeForLike');
      const ratio = tradeRatio(s, a.player, a.give);
      check(p.resources[a.give] >= ratio, 'notEnoughResources');
      check(s.bank[a.receive] > 0, 'bankEmpty');
      give(s, a.player, a.give, -ratio);
      give(s, a.player, a.receive, 1);
      s.trade = null;
      events.push({ type: 'bankTraded', player: a.player, give: a.give, ratio, receive: a.receive });
      return;
    }
    case 'offerTrade': {
      inMain();
      checkTerms(a);
      check(has(p.resources, a.give), 'notEnoughResources');
      s.trade = { give: a.give, want: a.want, responses: {} };
      events.push({ type: 'tradeOffered', player: a.player, give: a.give, want: a.want });
      return;
    }
    case 'confirmTrade': {
      inMain();
      check(s.trade, 'noTradeOpen');
      const answer = s.trade.responses[a.partner];
      // The terms are named, so that a trade never goes through on others than the player saw.
      const named = a.terms;
      const terms = named ? counters(answer).find((c) => sameTerms(c, named)) : answer === 'accept' ? s.trade : undefined;
      check(terms, 'tradeChanged');
      const other = s.players[a.partner]!;
      check(has(p.resources, terms.give) && has(other.resources, terms.want), 'notEnoughResources');
      for (const r of RESOURCES) {
        const delta = (terms.want[r] ?? 0) - (terms.give[r] ?? 0);
        p.resources[r] += delta;
        other.resources[r] -= delta;
      }
      events.push({ type: 'tradeCompleted', player: a.player, partner: a.partner, give: terms.give, want: terms.want });
      s.trade = null;
      return;
    }
    case 'cancelTrade': {
      check(s.trade, 'noTradeOpen');
      s.trade = null;
      events.push({ type: 'tradeCancelled', player: a.player });
      return;
    }
    case 'endTurn': {
      inMain();
      p.cards.push(...p.newCards);
      p.newCards = [];
      s.trade = null;
      startTurn(s, (t.player + 1) % s.config.players, events);
      return;
    }
    default:
      check(false, 'unknownAction');
  }
}

function startTurn(s: GameState, player: PlayerId, events: GameEvent[]) {
  s.turn = { player, number: s.turn.number + 1, phase: 'preRoll', dice: null, cardPlayed: false };
  events.push({ type: 'turnStarted', player });
}

/** Snake order: 0..n-1 then n-1..0, counted from the starting player (R3.2, R3.3). */
function advanceSetup(s: GameState, events: GameEvent[]) {
  const n = s.config.players;
  s.setupStep++;
  s.setupVertex = null;
  if (s.setupStep === n * 2) return startTurn(s, s.startPlayer, events);
  const seat = s.setupStep < n ? s.setupStep : n * 2 - 1 - s.setupStep;
  s.turn.player = (s.startPlayer + seat) % n;
  s.turn.phase = 'setupSettlement';
}

function produce(s: GameState, sum: number, events: GameEvent[]) {
  const due: { player: PlayerId; hex: number; resource: Resource; amount: number }[] = [];
  for (const hex of s.board.hexes) {
    const resource = PRODUCES[hex.terrain];
    if (hex.number !== sum || hex.id === s.raider || !resource) continue;
    for (const v of hex.vertices) {
      const b = s.buildings[v];
      if (b) due.push({ player: b.player, hex: hex.id, resource, amount: b.type === 'city' ? 2 : 1 });
    }
  }
  const gains: typeof due = [];
  for (const r of RESOURCES) {
    const forR = due.filter((d) => d.resource === r);
    const owed = forR.reduce((n, d) => n + d.amount, 0);
    if (!owed) continue;
    if (owed > s.bank[r]) {
      events.push({ type: 'shortage', resource: r });
      if (new Set(forR.map((d) => d.player)).size > 1) continue; // nobody (R5.3)
    }
    for (const d of forR) {
      const amount = Math.min(d.amount, s.bank[r]); // single claimant takes what is left (R5.4)
      if (!amount) continue;
      give(s, d.player, r, amount);
      gains.push({ ...d, amount });
    }
  }
  events.push({ type: 'produced', gains });
}

function discard(s: GameState, player: PlayerId, resources: Partial<Resources>, events: GameEvent[]) {
  const needed = s.discards[player];
  check(s.turn.phase === 'discard' && needed, 'notNow');
  check(validCounts(resources) && total(resources) === needed, 'wrongDiscardCount');
  check(has(s.players[player]!.resources, resources), 'notEnoughResources');
  for (const r of RESOURCES) give(s, player, r, -(resources[r] ?? 0));
  delete s.discards[player];
  events.push({ type: 'discarded', player, count: needed });
  if (Object.keys(s.discards).length === 0) s.turn.phase = 'moveRaider';
}

function steal(s: GameState, thief: PlayerId, victim: PlayerId, events: GameEvent[]) {
  const hand = RESOURCES.flatMap((r) => Array<Resource>(s.players[victim]!.resources[r]).fill(r));
  if (!hand.length) return;
  const resource = hand[randomInt(s.rng, hand.length)]!;
  s.players[victim]!.resources[resource]--;
  s.players[thief]!.resources[resource]++;
  events.push({ type: 'stole', player: thief, victim, resource });
}

function updateLongestTrail(s: GameState, events: GameEvent[]) {
  const lengths = s.players.map((_, i) => longestTrail(s, i));
  const best = Math.max(...lengths);
  const holder = s.awards.longestTrail;
  let next: PlayerId | null = null;
  if (best >= MIN_LONGEST_TRAIL) {
    const leaders = lengths.flatMap((n, i) => (n === best ? [i] : []));
    if (holder !== null && leaders.includes(holder)) next = holder;
    else if (leaders.length === 1) next = leaders[0]!;
  }
  if (next !== holder) {
    s.awards.longestTrail = next;
    events.push({ type: 'longestTrailChanged', player: next, previous: holder, length: best });
  }
}

function updateStrongestGuard(s: GameState, player: PlayerId, events: GameEvent[]) {
  const played = s.players[player]!.guardsPlayed;
  const holder = s.awards.strongestGuard;
  if (holder === player || played < MIN_STRONGEST_GUARD) return;
  if (holder !== null && played <= s.players[holder]!.guardsPlayed) return;
  s.awards.strongestGuard = player;
  events.push({ type: 'strongestGuardChanged', player, previous: holder });
}

/** Only the player whose turn it is can win (R13.2, R13.3). */
function checkWinner(s: GameState, events: GameEvent[]) {
  const { player, phase } = s.turn;
  if (s.winner !== null || phase === 'setupSettlement' || phase === 'setupTrail') return;
  const points = totalPoints(s, player);
  if (points < s.config.victoryTarget) return;
  s.winner = player;
  s.turn.phase = 'gameOver';
  s.trade = null;
  events.push({ type: 'gameWon', player, points });
}
