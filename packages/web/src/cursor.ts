/**
 * Which mouse pointer the player sees: 'dot' is a small white circle, 'mouse' is the usual pointer.
 * The choice is kept on this device, separately for each page, because their starting points differ:
 *  - the stereo pair (pointer.ts) draws a pointer of its own, one copy per eye, since the real cursor
 *    can only be in one place: a dot to begin with, or an arrow in the style of the usual one.
 *  - the regular page has the real cursor to begin with ('mouse'); 'dot' hides it and draws the dot.
 * The style sheets look at the classes the page carries, so a change shows at once.
 */
export type Cursor = 'dot' | 'mouse';
export type Page = 'flat' | 'stereo';

const KEYS: Record<Page, string> = { stereo: 'harbor-isles.cursor', flat: 'harbor-isles.cursor.flat' };
const DEFAULTS: Record<Page, Cursor> = { stereo: 'dot', flat: 'mouse' };

let page: Page = 'stereo';
function kept(): Cursor {
  try {
    const value = localStorage.getItem(KEYS[page]);
    if (value === 'dot' || value === 'mouse') return value;
  } catch { /* no storage: the default */ }
  return DEFAULTS[page];
}
let current: Cursor = kept();

const mark = () => {
  if (typeof document === 'undefined') return;
  const classes = document.documentElement.classList;
  classes.toggle('mouse-cursor', current === 'mouse');
  classes.toggle('flat-dot', page === 'flat' && current === 'dot');
};
mark();

export const cursor = () => current;
/** The player's choice, kept on this device. Anything unknown is the dot. */
export function setCursor(next: Cursor) {
  current = next === 'mouse' ? 'mouse' : 'dot';
  mark();
  try { localStorage.setItem(KEYS[page], current); } catch { /* private browsing */ }
}

/** The regular page calls this once: it has its own starting point, and draws the dot itself. */
export function startCursor(which: Page) {
  page = which;
  current = kept();
  mark();
  if (which !== 'flat' || typeof document === 'undefined') return;
  const dot = document.createElement('i');
  dot.className = 'flat-dot-marker';
  dot.hidden = true;
  document.body.append(dot);
  document.addEventListener('pointermove', (e) => {
    const show = current === 'dot' && e.pointerType !== 'touch';
    dot.hidden = !show;
    if (show) dot.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  });
  document.documentElement.addEventListener('pointerleave', () => { dot.hidden = true; });
}
