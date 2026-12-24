/**
 * In Firebase play a guest's view is written by the host's browser, which is another player's
 * machine. Some of its values end up in the page's HTML, so it is checked before use: every word
 * the game itself puts in a view is a plain identifier, and only player names are free text
 * (cleaned here; the screen escapes them).
 */
import { shownNames, type GameEvent, type GameState } from '../../../engine/src/index.ts';

export interface Snapshot { seq: number; seat: number; names: string[]; view: GameState; events: GameEvent[] }

const PLAIN = /^[A-Za-z0-9_-]*$/;

export function plain(value: unknown): boolean {
  if (typeof value === 'string') return PLAIN.test(value);
  if (typeof value !== 'object' || value === null) return true;
  return Object.entries(value).every(([key, inner]) => PLAIN.test(key) && plain(inner));
}

/** The snapshot, or null if it is not one the game would have written. */
export function readSnapshot(text: string): Snapshot | null {
  try {
    const { names, ...rest } = JSON.parse(text) as Snapshot;
    if (!Array.isArray(names) || !names.every((n) => typeof n === 'string') || !plain(rest)) return null;
    return { ...rest, names: shownNames(names) };
  } catch { return null; }
}
