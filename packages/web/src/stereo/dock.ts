/**
 * The game's buttons beside the pair, for a phone held sideways: one ordinary set at the thumb instead of one in each
 * copy, so that the height goes to the board. Above them is a burger that opens the bar with the display's own
 * buttons. GameUI still writes into the left copy; this repeats what it wrote. short.css says when this shows.
 */
import { t } from '../i18n/index.ts';

export interface Dock {
  /** True while the buttons stand here and not in the copies. */
  shown(): boolean;
  /** The buttons to dress. */
  grid: HTMLElement;
  /** Take over the buttons as GameUI wrote them. Under a dialog they can't be pressed, like the ones in the copies. */
  update(actions: HTMLElement, dialog: boolean): void;
  /** Close the bar. */
  close(): void;
}

/** `game` has the .stereo-bar already. The dock's markup is added after it. */
export function createDock(game: HTMLElement): Dock {
  const bar = game.querySelector<HTMLElement>('.stereo-bar')!;
  bar.id = 'stereoBar';
  game.insertAdjacentHTML('beforeend', `
    <div class="dock-away" hidden></div>
    <div class="dock">
      <button type="button" class="burger" aria-controls="stereoBar" aria-expanded="false" aria-label="${t('stereo.more')}" title="${t('stereo.more')}">
        <svg class="icon" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>
      </button>
      <div class="dock-buttons"></div>
    </div>`);
  const burger = game.querySelector<HTMLElement>('.burger')!;
  const grid = game.querySelector<HTMLElement>('.dock-buttons')!;
  /** Lies over everything else while the bar is open, so a tap outside only closes the bar. */
  const away = game.querySelector<HTMLElement>('.dock-away')!;

  function open(on: boolean) {
    bar.classList.toggle('open', on);
    away.hidden = !on;
    burger.setAttribute('aria-expanded', String(on));
  }
  burger.onclick = () => open(!bar.classList.contains('open'));
  away.onclick = () => open(false);
  // Size and the way of looking are tried out while watching the pair; the other buttons are done with one press.
  bar.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    if (button && !button.matches('[data-size], [data-cross]')) open(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });

  return {
    grid,
    shown: () => grid.offsetWidth > 0,
    update(actions, dialog) {
      grid.innerHTML = actions.innerHTML;
      grid.inert = dialog;
    },
    close: () => open(false),
  };
}
