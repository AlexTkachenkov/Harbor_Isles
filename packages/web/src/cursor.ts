/**
 * Which mouse pointer the stereo pair draws for the player (pointer.ts draws one copy per eye, since
 * the real cursor can only be in one place): 'dot' is a small white circle, 'mouse' is an arrow like
 * the usual one. The choice is kept on this device. The style sheet looks at the class the page
 * carries, so a change shows at once.
 */
export type Cursor = 'dot' | 'mouse';

const KEY = 'harbor-isles.cursor';
let current: Cursor = 'dot';
try { if (localStorage.getItem(KEY) === 'mouse') current = 'mouse'; } catch { /* no storage: the default */ }

const mark = () => { if (typeof document !== 'undefined') document.documentElement.classList.toggle('mouse-cursor', current === 'mouse'); };
mark();

export const cursor = () => current;
/** The player's choice, kept on this device. Anything unknown is the dot. */
export function setCursor(next: Cursor) {
  current = next === 'mouse' ? 'mouse' : 'dot';
  mark();
  try { localStorage.setItem(KEY, current); } catch { /* private browsing */ }
}
