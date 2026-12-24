/**
 * Going from the stereo page to the regular one without losing the game. A game on this device is in the shared
 * save (session/saves.ts), and an online seat is in this tab's own storage (online/backend.ts), which both pages see.
 * All that has to be passed on is that a local game was on screen, so the regular page opens it instead of its menu.
 */
const KEY = 'harbor-isles.continue';
type Tab = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The regular page, seen from the stereo page's address. A page opened as a file needs its full name. */
export const regularPage = (stereo: string) => new URL(stereo.startsWith('file:') ? '../index.html' : '../', stereo).href;

/** `tab` is a function because merely reading `sessionStorage` can throw. */
export function bringGame(tab: () => Tab = () => sessionStorage) {
  try { tab().setItem(KEY, '1'); } catch { /* the regular page opens its menu, with "Resume" */ }
}
/** Whether this page was opened with a local game to go on with. True once: a later reload opens the menu as usual. */
export function broughtGame(tab: () => Tab = () => sessionStorage): boolean {
  try {
    const brought = tab().getItem(KEY) !== null;
    tab().removeItem(KEY);
    return brought;
  } catch { return false; }
}
