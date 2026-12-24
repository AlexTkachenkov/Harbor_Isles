/** Read-only rule queries. They also work on a player's redacted view (for their own seat). */
import { AWARD_POINTS, COSTS, type Buildable } from './data.ts';
import { RESOURCES, type Card, type GameState, type PlayerId, type Resource, type Resources, type TradeAnswer, type TradeTerms } from './types.ts';

export const total = (r: Partial<Resources>): number => RESOURCES.reduce((n, k) => n + (r[k] ?? 0), 0);
export const has = (have: Resources, need: Partial<Resources>): boolean =>
  RESOURCES.every((k) => have[k] >= (need[k] ?? 0));
export const canAfford = (state: GameState, player: PlayerId, item: Buildable): boolean =>
  has(state.players[player]!.resources, COSTS[item]);
export const handCount = (state: GameState, player: PlayerId): number =>
  state.players[player]!.handCount ?? total(state.players[player]!.resources);
export const cardCount = (state: GameState, player: PlayerId): number =>
  state.players[player]!.cardCount ?? state.players[player]!.cards.length + state.players[player]!.newCards.length;

/** Points everyone can see (R13.1 without hidden landmarks). */
export function publicPoints(state: GameState, player: PlayerId): number {
  let points = 0;
  for (const b of state.buildings) if (b?.player === player) points += b.type === 'city' ? 2 : 1;
  if (state.awards.longestTrail === player) points += AWARD_POINTS;
  if (state.awards.strongestGuard === player) points += AWARD_POINTS;
  return points;
}
export function totalPoints(state: GameState, player: PlayerId): number {
  const p = state.players[player]!;
  return publicPoints(state, player) + [...p.cards, ...p.newCards].filter((c) => c === 'landmark').length;
}

export function tradeRatio(state: GameState, player: PlayerId, give: Resource): number {
  let ratio = 4;
  for (const h of state.board.harbors) {
    const e = state.board.edges[h.edge]!;
    if (![e.a, e.b].some((v) => state.buildings[v]?.player === player)) continue;
    if (h.type === give) return 2;
    if (h.type === 'any') ratio = 3;
  }
  return ratio;
}

/** Distance rule (R6.3). */
export function isOpenVertex(state: GameState, vertex: number): boolean {
  return !state.buildings[vertex] && state.board.vertices[vertex]!.adjacent.every((v) => !state.buildings[v]);
}

export function settlementSpots(state: GameState, player: PlayerId, setup = false): number[] {
  return state.board.vertices
    .filter((v) => isOpenVertex(state, v.id) && (setup || v.edges.some((e) => state.trails[e] === player)))
    .map((v) => v.id);
}

/** Empty edges connected to the player's network (R6.2). */
export function trailSpots(state: GameState, player: PlayerId): number[] {
  const connects = (vertex: number) => {
    const b = state.buildings[vertex];
    if (b) return b.player === player;
    return state.board.vertices[vertex]!.edges.some((e) => state.trails[e] === player);
  };
  return state.board.edges
    .filter((e) => state.trails[e.id] === null && (connects(e.a) || connects(e.b)))
    .map((e) => e.id);
}

export function citySpots(state: GameState, player: PlayerId): number[] {
  return state.buildings.flatMap((b, v) => (b?.player === player && b.type === 'settlement' ? [v] : []));
}

export function stealCandidates(state: GameState, mover: PlayerId, hex: number): PlayerId[] {
  const found = new Set<PlayerId>();
  for (const v of state.board.hexes[hex]!.vertices) {
    const b = state.buildings[v];
    if (b && b.player !== mover && handCount(state, b.player) > 0) found.add(b.player);
  }
  return [...found].sort();
}

/** May this player play this card right now? (R8.2, R8.3) */
export function canPlay(state: GameState, player: PlayerId, card: Card): boolean {
  const t = state.turn;
  return card !== 'landmark' && t.player === player && !t.cardPlayed
    && (t.phase === 'preRoll' || t.phase === 'main') && state.players[player]!.cards.includes(card);
}

/** The counteroffers in a player's answer, oldest first (R7.2). */
export const counters = (answer: TradeAnswer | undefined): TradeTerms[] =>
  (answer === undefined || typeof answer === 'string' ? [] : Array.isArray(answer) ? answer : [answer]);

export const sameTerms = (a: TradeTerms, b: TradeTerms) =>
  RESOURCES.every((r) => (a.give?.[r] ?? 0) === (b.give?.[r] ?? 0) && (a.want?.[r] ?? 0) === (b.want?.[r] ?? 0));
