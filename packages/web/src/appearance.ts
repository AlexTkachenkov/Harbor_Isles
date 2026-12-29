/**
 * Light or dark: the page's background and controls, the stereo ground and the board's sea.
 * 'auto' follows the device; 'light' and 'dark' are the player's own choice, kept on this device.
 * The style sheet colours the page from the data-theme the page carries (style.css), and the parts
 * drawn on a canvas ask isDark() when they are drawn.
 */
import { key } from './edition.ts';

export type Appearance = 'auto' | 'light' | 'dark';

const KEY = key('appearance');
let chosen: Appearance = 'auto';
try {
  const kept = localStorage.getItem(KEY);
  if (kept === 'light' || kept === 'dark') chosen = kept;
} catch { /* no storage: follow the device */ }

const device = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
const listeners: (() => void)[] = [];

export const appearance = () => chosen;
export const isDark = () => chosen === 'dark' || (chosen === 'auto' && !!device?.matches);

function mark() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (chosen === 'auto') root.removeAttribute('data-theme');
  else root.dataset.theme = chosen;
}
mark();
/** The device switched while the choice is auto: whatever was drawn in the old colours must be drawn again. */
device?.addEventListener('change', () => { if (chosen === 'auto') for (const l of listeners) l(); });

/** Called after the look changes, by the player or by the device. */
export const onAppearance = (listener: () => void) => { listeners.push(listener); };

/** The player's choice, kept on this device. Anything unknown is auto. */
export function setAppearance(next: Appearance) {
  chosen = next === 'light' || next === 'dark' ? next : 'auto';
  mark();
  try {
    if (chosen === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, chosen);
  } catch { /* private browsing */ }
  for (const l of listeners) l();
}
