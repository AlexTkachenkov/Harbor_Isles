import { total } from './rules.ts';
import type { GameEvent, GameState, PlayerId } from './types.ts';
import { emptyResources } from './engine.ts';

/** The state with everything this seat must not see removed (other hands, deck order, seed). */
export function viewFor(state: GameState, viewer: PlayerId): GameState {
  const view = structuredClone(state);
  view.rng = [0, 0, 0, 0];
  view.deck = view.deck.map(() => 'guard' as const);
  view.players.forEach((p, i) => {
    if (i === viewer || view.winner !== null) return;
    p.handCount = total(p.resources);
    p.cardCount = p.cards.length + p.newCards.length;
    p.resources = emptyResources();
    p.cards = [];
    p.newCards = [];
  });
  return view;
}

/** Hide which card was bought or stolen from seats that weren't involved. viewer null = public log. */
export function eventsFor(events: GameEvent[], viewer: PlayerId | null): GameEvent[] {
  return events.map((e) => {
    if (e.type === 'stole' && viewer !== e.player && viewer !== e.victim) return { ...e, resource: null };
    if (e.type === 'cardBought' && viewer !== e.player) return { ...e, card: null };
    return e;
  });
}
