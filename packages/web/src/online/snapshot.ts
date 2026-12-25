/**
 * In Firebase play a guest's view is written by the host's browser, which is another player's
 * machine. Some of its values end up in the page's HTML, so it is checked before use: every word
 * the game itself puts in a view is a plain identifier, and only player names are free text
 * (the screen escapes those).
 */
import { isColor } from '../theme.ts';
import type { GameEvent, GameState } from '../../../engine/src/index.ts';

/** `colors` is missing when the host's page is older than picking colours online. */
export interface Snapshot { seq: number; seat: number; names: string[]; colors?: number[]; view: GameState; events: GameEvent[] }

const PLAIN = /^[A-Za-z0-9_-]*$/;

export function plain(value: unknown): boolean {
  if (typeof value === 'string') return PLAIN.test(value);
  if (typeof value !== 'object' || value === null) return true;
  return Object.entries(value).every(([key, inner]) => PLAIN.test(key) && plain(inner));
}

/** One of the four colours for each player, all different. */
const validColors = (colors: unknown, players: number) =>
  Array.isArray(colors) && colors.length === players && colors.every(isColor) && new Set(colors).size === players;

/** The snapshot, or null if it is not one the game would have written. */
export function readSnapshot(text: string): Snapshot | null {
  try {
    const { names, ...rest } = JSON.parse(text) as Snapshot;
    if (!Array.isArray(names) || !names.every((n) => typeof n === 'string') || !plain(rest)) return null;
    if (rest.colors !== undefined && !validColors(rest.colors, names.length)) return null;
    return { ...rest, names };
  } catch { return null; }
}
