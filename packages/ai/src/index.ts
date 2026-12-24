/**
 * Computer opponents. A bot sits on the player side of the engine boundary: it is given the same
 * redacted view a person would see (viewFor) and picks from legalActions. It never sees hidden cards.
 * To add a harder rank, write another Bot and point its difficulty at it in BOTS.
 */
import {
  COSTS, PRODUCES, RESOURCES, handCount, legalActions, openOffers, publicPoints, total, tradeRatio,
  type Action, type GameState, type PlayerId, type Resource, type Resources,
} from '../../engine/src/index.ts';

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface Bot {
  /** The action to take now, or null if it isn't this seat's move. */
  choose(view: GameState, seat: PlayerId): Action | null;
}

type Of<T> = Extract<Action, { type: T }>;
const pips = (n: number | null) => (n === null ? 0 : 6 - Math.abs(7 - n));

function vertexValue(s: GameState, vertex: number, owned = new Set<Resource>()): number {
  const seen = new Set(owned);
  let value = 0;
  for (const h of s.board.vertices[vertex]!.hexes) {
    const hex = s.board.hexes[h]!;
    const resource = PRODUCES[hex.terrain];
    if (!resource) continue;
    value += pips(hex.number) + (seen.has(resource) ? 0 : 1.5);
    seen.add(resource);
  }
  return value;
}
const produced = (s: GameState, seat: PlayerId) => new Set(
  s.buildings.flatMap((b, v) => (b?.player === seat ? s.board.vertices[v]!.hexes : []))
    .flatMap((h) => PRODUCES[s.board.hexes[h]!.terrain] ?? []),
);
/** How promising a trail is: the best open corner at or next to its ends. */
function trailValue(s: GameState, edge: number): number {
  const { a, b } = s.board.edges[edge]!;
  const open = (v: number) => !s.buildings[v] && s.board.vertices[v]!.adjacent.every((n) => !s.buildings[n]);
  const near = [a, b].flatMap((v) => [v, ...s.board.vertices[v]!.adjacent]);
  return Math.max(0, ...near.filter(open).map((v) => vertexValue(s, v)));
}

const missing = (have: Resources, need: Partial<Resources>) =>
  RESOURCES.reduce((n, r) => n + Math.max(0, (need[r] ?? 0) - have[r]), 0);

/** What the bot is saving for. */
function goals(s: GameState, seat: PlayerId): Partial<Resources>[] {
  const p = s.players[seat]!;
  const list: Partial<Resources>[] = [];
  const spots = s.board.vertices.some((v) => !s.buildings[v.id] && v.adjacent.every((n) => !s.buildings[n]) && v.edges.some((e) => s.trails[e] === seat));
  if (p.supply.city > 0 && s.buildings.some((b) => b?.player === seat && b.type === 'settlement')) list.push(COSTS.city);
  if (p.supply.settlement > 0) list.push(spots ? COSTS.settlement : COSTS.trail);
  if (s.deck.length) list.push(COSTS.card);
  return list;
}
const distance = (have: Resources, list: Partial<Resources>[]) => Math.min(9, ...list.map((g, i) => missing(have, g) + i * 0.1));

export function simpleBot(random: () => number = Math.random): Bot {
  const best = <T>(items: T[], score: (item: T) => number): T | undefined => {
    let top: T | undefined, high = -Infinity;
    for (const item of items) {
      const value = score(item) + random() * 0.5;
      if (value > high) [top, high] = [item, value];
    }
    return top;
  };

  return {
    choose(s, seat) {
      const me = s.players[seat]!;
      const hand = me.resources;

      if (s.turn.phase === 'discard') {
        let n = s.discards[seat] ?? 0;
        if (!n) return null;
        const left = { ...hand };
        const resources: Partial<Resources> = {};
        while (n--) {
          const r = best([...RESOURCES], (k) => left[k])!;
          left[r]--;
          resources[r] = (resources[r] ?? 0) + 1;
        }
        return { type: 'discard', player: seat, resources };
      }

      const actions = legalActions(s, seat);
      if (!actions.length) return null;
      const of = <T extends Action['type']>(type: T) => actions.filter((a): a is Of<T> => a.type === type);

      if (seat !== s.turn.player) {
        const offers = openOffers(s);
        const offer = offers.find((o) => !o.responses[seat]);
        if (!offer) return null;
        // Several offers can go through, so this one is judged as if those already accepted had.
        const hand = { ...me.resources };
        for (const o of offers)
          if (o.responses[seat] === 'accept') for (const r of RESOURCES) hand[r] += (o.give[r] ?? 0) - (o.want[r] ?? 0);
        const after = { ...hand };
        for (const r of RESOURCES) after[r] += (offer.give[r] ?? 0) - (offer.want[r] ?? 0);
        const list = goals(s, seat);
        const good = of('respondTrade').some((a) => a.offer === offer.id && a.response === 'accept')
          && RESOURCES.every((r) => after[r] >= 0)
          && publicPoints(s, s.turn.player) < s.config.victoryTarget - 2
          && total(offer.give) >= total(offer.want)
          && distance(after, list) < distance(hand, list);
        return { type: 'respondTrade', player: seat, offer: offer.id, response: good ? 'accept' : 'decline' };
      }

      switch (s.turn.phase) {
        case 'setupSettlement':
          return best(of('placeSettlement'), (a) => vertexValue(s, a.vertex, produced(s, seat)))!;
        case 'setupTrail':
        case 'trailBuilding':
          return best(of('placeTrail'), (a) => trailValue(s, a.edge))!;
        case 'preRoll': {
          const blocked = s.board.hexes[s.raider]!.vertices.some((v) => s.buildings[v]?.player === seat);
          return (blocked && of('playGuard')[0]) || { type: 'rollDice', player: seat };
        }
        case 'moveRaider':
          return best(of('moveRaider'), (a) => s.board.hexes[a.hex]!.vertices.reduce((sum, v) => {
            const b = s.buildings[v];
            if (!b) return sum;
            const weight = pips(s.board.hexes[a.hex]!.number) * (b.type === 'city' ? 2 : 1);
            return sum + (b.player === seat ? -3 * weight : weight * (1 + publicPoints(s, b.player) / 5) + (handCount(s, b.player) ? 1 : 0));
          }, 0))!;
        case 'steal':
          return best(of('steal'), (a) => handCount(s, a.victim) + publicPoints(s, a.victim))!;
      }

      // Main phase.
      const city = best(of('upgradeToCity'), (a) => vertexValue(s, a.vertex));
      if (city) return city;
      const settlement = best(of('placeSettlement'), (a) => vertexValue(s, a.vertex, produced(s, seat)));
      if (settlement) return settlement;

      const list = goals(s, seat);
      const spotOpen = list.includes(COSTS.settlement);
      const trails = of('placeTrail').filter((a) => trailValue(s, a.edge) > 0);
      // Extend when there is nowhere to settle, or with plenty of spare material.
      if (trails.length && (!spotOpen ? me.supply.settlement > 0 : hand.timber > 2 && hand.clay > 2))
        return best(trails, (a) => trailValue(s, a.edge))!;

      const windfall = best(of('playWindfall'), (a) => {
        const after = { ...hand };
        for (const r of a.resources) after[r]++;
        return distance(hand, list) - distance(after, list);
      });
      if (windfall && distance(hand, list) >= 1) return windfall;
      if (of('playCorner').length && s.players.some((_, i) => i !== seat && handCount(s, i) > 2))
        return best(of('playCorner'), (a) => Math.max(0, 4 - hand[a.resource]))!;
      if (of('playTrailblazing')[0] && !spotOpen) return of('playTrailblazing')[0]!;
      if (of('playGuard')[0]) return of('playGuard')[0]!;

      const trades = of('bankTrade')
        .map((a) => {
          const ratio = tradeRatio(s, seat, a.give);
          const after = { ...hand, [a.give]: hand[a.give] - ratio, [a.receive]: hand[a.receive] + 1 };
          return { a, gain: distance(hand, list) - distance(after, list) };
        })
        .filter((x) => x.gain > 0.5);
      if (trades.length) return best(trades, (x) => x.gain)!.a;

      const buy = of('buyCard')[0];
      if (buy && (list.length === 1 || total(hand) > 5 || random() < 0.5)) return buy;
      return { type: 'endTurn', player: seat };
    },
  };

}

export const BOTS: Record<Difficulty, () => Bot> = {
  easy: () => simpleBot(),
  medium: () => simpleBot(),
  hard: () => simpleBot(),
};
