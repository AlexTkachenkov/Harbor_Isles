/**
 * How the game is shown: 'flat' is the regular display, 'stereo' the side-by-side 3D one. Both are on the one page,
 * and main.ts swaps them. The player's choice is kept on this device.
 */
import { key } from './edition.ts';

export type Display = 'flat' | 'stereo';

const KEY = key('display');
let current: Display = 'flat';
try { if (localStorage.getItem(KEY) === 'stereo') current = 'stereo'; } catch { /* no storage: the regular one */ }

export const display = () => current;
/** For this visit only: a second phone (stereo/duo.ts) shows stereo without changing its own choice. */
export function showDisplay(next: Display) { current = next === 'stereo' ? 'stereo' : 'flat'; }
/** The player's choice, kept on this device. */
export function setDisplay(next: Display) {
  showDisplay(next);
  try { localStorage.setItem(KEY, current); } catch { /* private browsing */ }
}

let locked = false;
/** Two linked phones need stereo on both, so the choice is put away until they unlink. */
export const lockDisplay = (on: boolean) => { locked = on; };
export const displayLocked = () => locked;
