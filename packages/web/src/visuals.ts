/**
 * Which look the game has: 'simple' is the original one with emoji, 'illustrated' uses our own
 * artwork. New artwork should ask illustrated() when it is drawn and keep the simple version too.
 */
import { key } from './edition.ts';

export type Visuals = 'simple' | 'illustrated';

const KEY = key('visuals');
let current: Visuals = 'illustrated';
try { if (localStorage.getItem(KEY) === 'simple') current = 'simple'; } catch { /* no storage: the default */ }

export const visuals = () => current;
export const illustrated = () => current === 'illustrated';
/** For this page only: a second phone follows the first one without changing its own choice. */
export function showVisuals(next: Visuals) { current = next === 'simple' ? 'simple' : 'illustrated'; }
/** The player's choice, kept on this device. */
export function setVisuals(next: Visuals) {
  showVisuals(next);
  try { localStorage.setItem(KEY, current); } catch { /* private browsing */ }
}
export const toggleVisuals = () => setVisuals(illustrated() ? 'simple' : 'illustrated');
