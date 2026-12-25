/**
 * How the start of your own turn looks: today a tab with "Your turn!" that drops in from the top of the
 * board. To replace the animation, change only this file and its block in style.css. When it plays, and when it has to make way,
 * is decided by its callers (ui.ts and stage.ts), and the signs that stay for the whole turn are in turn-sign.ts.
 */
import { t } from './i18n/index.ts';

/** As long as the animation in style.css. */
const LASTS = 2200;

/**
 * Plays the call in `layer`, which covers the board and takes no clicks. The stereo page calls this once per
 * eye, so both calls have to look the same. With animations off, <html> has the class `still`: show a still sign.
 * Returns how to take it away early; doing so twice does no harm.
 */
export function playTurnCall(layer: HTMLElement, color: string): () => void {
  const el = document.createElement('div');
  el.className = 'turn-call';
  el.textContent = t('turn.call');
  el.style.background = color;
  layer.append(el);
  setTimeout(() => el.remove(), LASTS);
  return () => el.remove();
}
