/**
 * The lasting signs that it is this person's turn: a frame round the board, a tinted prompt and chip, and the
 * tab's title. They need no animation. The call at the start of the turn is in turn-call.ts.
 */
import type { GameState } from '../../engine/src/index.ts';
import { beta } from './edition.ts';
import { t } from './i18n/index.ts';
import type { Session } from './session/session.ts';
import { PLAYER_COLORS } from './theme.ts';

/** Whether it is the turn of the one person at this screen. Never on a screen that several players share. */
export function ownTurn(session: Session, s: GameState): boolean {
  const seat = session.seat();
  return s.winner === null && s.turn.player === seat && session.names.some((_, i) => !session.controls(i));
}

/** The seat whose turn it is, or null to take the signs away. */
export function showTurnSign(seat: number | null) {
  // The stereo display copies this element's class to its second copy, and the style sheet does the rest from there.
  document.getElementById('players')!.className = seat === null ? '' : 'mine';
  if (seat !== null) document.documentElement.style.setProperty('--turn', PLAYER_COLORS[seat]!);
  const title = t(beta() ? 'beta.title' : 'app.title');
  document.title = seat === null ? title : `● ${t('turn.yours')} · ${title}`;
}
