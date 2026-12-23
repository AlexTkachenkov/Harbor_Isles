/**
 * Whether things on screen move. Until the player chooses, this follows the device's "reduce motion"
 * setting; a choice made in the game wins over it and is kept on this device.
 */
const KEY = 'harbor-isles.animations';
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
