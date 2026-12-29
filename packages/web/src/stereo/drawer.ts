/**
 * What makes room for the board on a phone held sideways. The game's buttons are in a drawer under the board of each
 * copy, opened by a small button beside the resources; only the turn's own button (Roll, End turn) stays out, in the
 * prompt's row. The bar with the display's buttons is behind a burger in the corner. short.css says when all this shows.
 */
import { key } from '../edition.ts';
import { t } from '../i18n/index.ts';

const KEY = key('stereo.drawer');

/** The drawer's button, for the left copy before it is repeated. */
export const drawerButton = () => `<button type="button" class="drawer" aria-expanded="false" aria-label="${t('stereo.drawer')}" title="${t('stereo.drawer')}">▲</button>`;

/** Starts the drawer as it was left. `changed` is called when it opens or closes. */
export function createDrawer(game: HTMLElement, changed: () => void) {
  const buttons = [...game.querySelectorAll<HTMLElement>('.drawer')];
  let open = false;
  function set(next: boolean) {
    open = next;
    game.classList.toggle('drawer-open', open);
    for (const button of buttons) {
      button.textContent = open ? '▼' : '▲';
      button.setAttribute('aria-expanded', String(open));
    }
  }
  for (const button of buttons) {
    button.onclick = () => {
      set(!open);
      try { localStorage.setItem(KEY, open ? 'open' : 'closed'); } catch { /* private browsing */ }
      changed();
    };
  }
  try { set(localStorage.getItem(KEY) === 'open'); } catch { /* private browsing */ }
}

export interface Burger {
  /** True while the bar is behind the burger, so on a phone held sideways. */
  shown(): boolean;
  /** Close the bar. */
  close(): void;
}

/** `game` has the .stereo-bar already. The burger is added after it. */
export function createBurger(game: HTMLElement): Burger {
  const bar = game.querySelector<HTMLElement>('.stereo-bar')!;
  bar.id = 'stereoBar';
  game.insertAdjacentHTML('beforeend', `
    <div class="bar-away" hidden></div>
    <button type="button" class="burger" aria-controls="stereoBar" aria-expanded="false" aria-label="${t('stereo.more')}" title="${t('stereo.more')}">
      <svg class="icon" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>
    </button>`);
  const burger = game.querySelector<HTMLElement>('.burger')!;
  /** Lies over everything else while the bar is open, so a tap outside only closes the bar. */
  const away = game.querySelector<HTMLElement>('.bar-away')!;

  function open(on: boolean) {
    game.classList.toggle('bar-open', on);
    away.hidden = !on;
    burger.setAttribute('aria-expanded', String(on));
  }
  burger.onclick = () => open(!game.classList.contains('bar-open'));
  away.onclick = () => open(false);
  // Size and the way of looking are tried out while watching the pair; the other buttons are done with one press.
  bar.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    if (button && !button.matches('[data-size], [data-cross]')) open(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
  return { shown: () => burger.offsetWidth > 0, close: () => open(false) };
}
