/**
 * What passes between two devices when a game moves from one to the other. The receiving device reads it as
 * untrusted: anyone can send somebody a link, and some of these values end up in the page's HTML.
 */
import { DIFFICULTIES } from '../../../ai/src/index.ts';
import type { Saved } from '../session/local.ts';
import { isColor } from '../theme.ts';
import { plain } from './snapshot.ts';

/** The seat name that marks a room as a moving game, so it isn't mistaken for an online game. */
export const MOVE_MARK = 'move-game';
/** How long a code works. It also works only once. */
export const OFFER_TIME = 5 * 60_000;

/** The game saved on a device, as text, or the code of an online room where the seat already changed hands. */
export type Parcel = { saved: string } | { room: string };
export const writeParcel = (parcel: Parcel) => JSON.stringify(parcel);
export function readParcel(text: string): Parcel | null {
  try {
    const { saved, room } = JSON.parse(text) as Record<string, unknown>;
    if (typeof room === 'string') return /^[A-Z2-9]{6}$/.test(room) ? { room } : null;
    return typeof saved === 'string' && readSaved(saved) ? { saved } : null;
  } catch { return null; }
}

/** A saved game from another device, or null if it isn't one the game would have written. */
export function readSaved(text: string): Saved | null {
  try {
    const { names, hide, state, difficulty, color } = JSON.parse(text) as Saved;
    if (!Array.isArray(names) || !names.every((n) => typeof n === 'string' && n.length <= 20)) return null;
    if (state?.version !== 1 || !plain(state) || state.players.length !== names.length) return null;
    if (names.length < 2 || names.length > 4 || !state.players[state.turn.player]) return null;
    if (difficulty !== undefined && !DIFFICULTIES.includes(difficulty)) return null;
    if (color !== undefined && !isColor(color)) return null;
    return { names, hide: hide === true, state, difficulty, color };
  } catch { return null; }
}

/** A guest's wish to go on from another device travels in the same queue as moves do. */
export const moveRequest = (to: string) => ({ type: 'moveSeat', to });
/** The user id the seat should go to, or null when the text is anything else. */
export function readMoveRequest(text: string): string | null {
  try {
    const { type, to } = JSON.parse(text) as Record<string, unknown>;
    return type === 'moveSeat' && typeof to === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(to) ? to : null;
  } catch { return null; }
}
