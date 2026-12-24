/** The turn player's open trade offers (R7.6). */
import { has } from './rules.ts';
import type { GameState, OpenOffer, PlayerId } from './types.ts';

/** Games saved before several offers could be open hold one, or none, in `trade`. */
export const openOffers = (s: GameState): OpenOffer[] => s.trades ?? (s.trade ? [{ ...s.trade, id: 0 }] : []);

/** The offer an action is about. Without a number it means the only one there is. */
export function findOffer(s: GameState, id: number | undefined): OpenOffer | undefined {
  const offers = openOffers(s);
  return id === undefined ? (offers.length === 1 ? offers[0] : undefined) : offers.find((o) => o.id === id);
}

/**
 * After a trade the other offers stay open, except those the turn player can no longer pay.
 * An answer the partner can no longer pay is taken back, so they can answer again.
 */
export function settleOffers(s: GameState, done: OpenOffer, partner: PlayerId) {
  const mine = s.players[s.turn.player]!.resources, theirs = s.players[partner]!.resources;
  s.trades = s.trades.filter((o) => o.id !== done.id && has(mine, o.give));
  for (const offer of s.trades) {
    const answer = offer.responses[partner];
    if (answer && answer !== 'decline' && !has(theirs, answer === 'accept' ? offer.want : answer.want)) delete offer.responses[partner];
  }
}
