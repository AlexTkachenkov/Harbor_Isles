/**
 * The colours of the players in a Firebase lobby, before the game starts. The host's browser decides
 * them, as it decides everything else, so two players can never end up with the same one. It tells every
 * player who has which in their own view, where the game itself will be written once it starts.
 */
import { isColor } from '../theme.ts';
import type { Profile } from './backend.ts';

/** Colours by user id. */
export type Colors = Record<string, number>;

/**
 * A colour for everyone in the room. What somebody already has stays theirs; a newcomer gets the usual
 * colour of the seat, or the first free one if that is taken.
 */
export function seatColors(seated: { seat: number; uid: string }[], known: Colors): Colors {
  const colors: Colors = {};
  const free = [0, 1, 2, 3];
  const give = (uid: string, color: number) => { colors[uid] = color; free.splice(free.indexOf(color), 1); };
  for (const { uid } of seated) {
    const color = Object.hasOwn(known, uid) ? known[uid] : undefined;
    if (color !== undefined && free.includes(color)) give(uid, color);
  }
  for (const { uid, seat } of seated) if (!Object.hasOwn(colors, uid)) give(uid, free.includes(seat) ? seat : free[0]!);
  return colors;
}

export const writeColors = (colors: Colors) => JSON.stringify({ colors });
/** The colours in a view written before the game started, or null if it is anything else. It comes from another player's machine. */
export function readColors(text: unknown): Colors | null {
  try {
    const { colors } = JSON.parse(String(text)) as { colors?: unknown };
    if (typeof colors !== 'object' || colors === null || Array.isArray(colors)) return null;
    return Object.values(colors).every(isColor) ? (colors as Colors) : null;
  } catch { return null; }
}

/** A guest's wish travels in the same queue as moves do later. */
export const profileRequest = (profile: Profile) => ({ type: 'profile', ...profile });
export function readProfileRequest(text: string): Profile | null {
  try {
    const { type, name, color } = JSON.parse(text) as Record<string, unknown>;
    if (type !== 'profile') return null;
    if (name !== undefined && typeof name !== 'string') return null;
    if (color !== undefined && !isColor(color)) return null;
    return { name, color };
  } catch { return null; }
}
