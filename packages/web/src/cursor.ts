/**
 * Which mouse pointer the player sees: 'dot' is a small white circle, 'mouse' is the usual pointer.
 * The choice is kept on this device, separately for each display, because their starting points differ:
 *  - the stereo pair (pointer.ts) draws a pointer of its own, one copy per eye, since the real cursor
 *    can only be in one place: a dot to begin with, or an arrow in the style of the usual one.
 *  - the regular display has the real cursor to begin with ('mouse'); 'dot' hides it and draws the dot.
 * The style sheets look at the classes the page carries, so a change shows at once.
 */
import { key } from './edition.ts';

export type Cursor = 'dot' | 'mouse';
export type Page = 'flat' | 'stereo';

const KEYS: Record<Page, string> = { stereo: key('cursor'), flat: key('cursor.flat') };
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

/** The regular display's own dot, made the first time it is on. */
let dot: HTMLElement | null = null;
/** Call when a display comes on: each has its own choice, and the regular one has the dot drawn for it. */
export function startCursor(which: Page) {
  page = which;
  current = kept();
  mark();
  if (dot) dot.hidden = true;
  if (dot || which !== 'flat' || typeof document === 'undefined') return;
  const marker = dot = document.createElement('i');
  marker.className = 'flat-dot-marker';
  marker.hidden = true;
  document.body.append(marker);
  document.addEventListener('pointermove', (e) => {
    const show = page === 'flat' && current === 'dot' && e.pointerType !== 'touch';
    marker.hidden = !show;
    if (show) marker.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  });
  document.documentElement.addEventListener('pointerleave', () => { marker.hidden = true; });
}
