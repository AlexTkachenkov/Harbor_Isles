/**
 * The lasting signs that it is this person's turn: a frame round the board, a tinted prompt and chip, and the
 * tab's title. They need no animation. The big call at the start of the turn is yourTurn() in stage.ts.
 */
import type { GameState } from '../../engine/src/index.ts';
import { t } from './i18n/index.ts';
import type { Session } from './session/session.ts';
import { PLAYER_COLORS } from './theme.ts';

/** Whether it is the turn of the one person at this screen. Never on a screen that several players share. */
export function ownTurn(session: Session, s: GameState): boolean {
  const seat = session.seat();
  return s.winner === null && s.turn.player === seat && session.names.some((_, i) => !session.controls(i));
}

/** The seat whose turn it is, or null to take the signs away. `waiting`: nothing has been done in this turn yet. */
export function showTurnSign(seat: number | null, waiting = false) {
  // The stereo page copies this element's class to its second copy, and the style sheet does the rest from there.
  document.getElementById('players')!.className = seat === null ? '' : waiting ? 'mine waiting' : 'mine';
  if (seat !== null) document.documentElement.style.setProperty('--turn', PLAYER_COLORS[seat]!);
  document.title = seat === null ? t('app.title') : `● ${t('turn.yours')} · ${t('app.title')}`;
}
