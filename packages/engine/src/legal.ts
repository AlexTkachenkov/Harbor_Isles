import {
  canAfford, canPlay, citySpots, has, settlementSpots, total, trailSpots, tradeRatio,
} from './rules.ts';
import { openOffers } from './offers.ts';
import { RESOURCES, type Action, type GameState, type PlayerId } from './types.ts';

/**
 * Every enumerable action the player could take now. Discards, trade offers and counteroffers
 * have too many forms to list: see state.discards and the offerTrade action.
 */
export function legalActions(s: GameState, player: PlayerId): Action[] {
  const t = s.turn;
  const p = s.players[player]!;
  const out: Action[] = [];
  if (t.phase === 'gameOver') return out;

  if (player !== t.player) {
    if (t.phase === 'main') for (const offer of openOffers(s)) {
      if (has(p.resources, offer.want)) out.push({ type: 'respondTrade', player, offer: offer.id, response: 'accept' });
      out.push({ type: 'respondTrade', player, offer: offer.id, response: 'decline' });
    }
    return out;
  }

  const cards = () => {
    if (canPlay(s, player, 'guard')) out.push({ type: 'playGuard', player });
    if (canPlay(s, player, 'trailblazing') && p.supply.trail > 0 && trailSpots(s, player).length)
      out.push({ type: 'playTrailblazing', player });
    if (canPlay(s, player, 'windfall')) {
      const need = Math.min(2, total(s.bank));
      RESOURCES.forEach((a, i) => {
        if (need === 1 && s.bank[a] > 0) out.push({ type: 'playWindfall', player, resources: [a] });
        if (need === 2)
          for (const b of RESOURCES.slice(i))
            if (a === b ? s.bank[a] >= 2 : s.bank[a] > 0 && s.bank[b] > 0)
              out.push({ type: 'playWindfall', player, resources: [a, b] });
      });
    }
    if (canPlay(s, player, 'corner'))
      for (const resource of RESOURCES) out.push({ type: 'playCorner', player, resource });
  };

  switch (t.phase) {
    case 'setupSettlement':
      for (const vertex of settlementSpots(s, player, true)) out.push({ type: 'placeSettlement', player, vertex });
      break;
    case 'setupTrail':
      for (const edge of s.board.vertices[s.setupVertex!]!.edges)
        if (s.trails[edge] === null) out.push({ type: 'placeTrail', player, edge });
      break;
    case 'preRoll':
      out.push({ type: 'rollDice', player });
      cards();
      break;
    case 'trailBuilding':
      for (const edge of trailSpots(s, player)) out.push({ type: 'placeTrail', player, edge });
      break;
    case 'moveRaider':
      for (const h of s.board.hexes) if (h.id !== s.raider) out.push({ type: 'moveRaider', player, hex: h.id });
      break;
    case 'steal':
      for (const victim of s.victims) out.push({ type: 'steal', player, victim });
      break;
    case 'main': {
      if (p.supply.trail > 0 && canAfford(s, player, 'trail'))
        for (const edge of trailSpots(s, player)) out.push({ type: 'placeTrail', player, edge });
      if (p.supply.settlement > 0 && canAfford(s, player, 'settlement'))
        for (const vertex of settlementSpots(s, player)) out.push({ type: 'placeSettlement', player, vertex });
      if (p.supply.city > 0 && canAfford(s, player, 'city'))
        for (const vertex of citySpots(s, player)) out.push({ type: 'upgradeToCity', player, vertex });
      if (s.deck.length > 0 && canAfford(s, player, 'card')) out.push({ type: 'buyCard', player });
      cards();
      for (const give of RESOURCES) {
        if (p.resources[give] < tradeRatio(s, player, give)) continue;
        for (const receive of RESOURCES)
          if (receive !== give && s.bank[receive] > 0) out.push({ type: 'bankTrade', player, give, receive });
      }
      for (const offer of openOffers(s)) {
        for (const [partner, response] of Object.entries(offer.responses)) {
          if (response === 'decline') continue;
          const terms = response === 'accept' ? offer : response;
          if (has(p.resources, terms.give)) out.push({ type: 'confirmTrade', player, offer: offer.id, partner: Number(partner) });
        }
        out.push({ type: 'cancelTrade', player, offer: offer.id });
      }
      out.push({ type: 'endTurn', player });
    }
  }
  return out;
}
