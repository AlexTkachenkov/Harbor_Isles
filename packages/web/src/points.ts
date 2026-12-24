import { publicPoints, totalPoints, type GameState, type PlayerId } from '../../engine/src/index.ts';
import type { Session } from './session/session.ts';

/**
 * The points in the player list. A Landmark's point is secret (R8.8), so it is counted only for the player
 * whose own screen this is. With open hands on one shared screen everybody is looking, so it is left out:
 * the player finds the card behind the Cards button.
 */
export function pointsShown(
  session: Pick<Session, 'seat' | 'controls'>, s: GameState, player: PlayerId, hideHands: boolean, covered: boolean,
): number {
  const shared = !hideHands && s.players.every((_, i) => session.controls(i));
  const own = player === session.seat() && session.controls(player) && !covered && !shared;
  return own ? totalPoints(s, player) : publicPoints(s, player);
}
