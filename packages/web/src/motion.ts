/**
 * Whether things on screen move. Until the player chooses, this follows the device's "reduce motion"
 * setting; a choice made in the game wins over it and is kept on this device.
 */
import { key } from './edition.ts';

const KEY = key('animations');
let chosen: boolean | null = null;
try {
  const kept = localStorage.getItem(KEY);
  if (kept === 'on' || kept === 'off') chosen = kept === 'on';
} catch { /* no storage: follow the device */ }

const device = matchMedia('(prefers-reduced-motion: reduce)');

export const animations = () => chosen ?? !device.matches;

/** For the style sheet, whose own animations stop under this class. */
const mark = () => document.documentElement.classList.toggle('still', !animations());
mark();
device.addEventListener('change', mark);

/** For this page only: a second phone follows the first one without changing its own choice. */
export function showAnimations(on: boolean) { chosen = on; mark(); }
/** The player's choice, kept on this device. */
export function setAnimations(on: boolean) {
  showAnimations(on);
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private browsing */ }
}

/**
 * How much of a movement is over, from 0 to 1. `now` is the clock of the picture being drawn, which is behind the real one
 * when the browser falls behind: a movement that has just started then hasn't begun yet, and waits at its first position.
 */
export const played = (now: number, start: number, duration: number) => Math.max(0, Math.min(1, (now - start) / duration));
