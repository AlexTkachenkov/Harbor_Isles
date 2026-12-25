/**
 * What passes between two phones that share one seat (duo.ts). The first phone runs the game and
 * sends its screen as it stands; the second only draws it and sends presses back. Both directions
 * are read as untrusted: anyone who has the code could be at the other end, and some of these
 * values end up in the page's HTML.
 */
import type { GameEvent, GameState } from '../../../engine/src/index.ts';
import { plain } from '../online/snapshot.ts';
import type { Spot } from '../render/renderer.ts';
import type { Shared } from '../ui.ts';
import type { Finger } from '../zoom.ts';

export interface Screen {
  /** Changes with each new or resumed game. */
  game: number;
  names: string[];
  seat: number;
  solo: boolean;
  hide: boolean;
  color: number;
  view: GameState;
  /** What is open and picked on the first phone. */
  ui: Shared;
  /** The last few things that happened, so the second phone can animate them too. */
  effects: { n: number; events: GameEvent[] }[];
}
/** `got` counts the presses received, so every press gets an answer. No screen: no game is on. */
export interface Frame { got: number; screen: Screen | null }

/** The board's zoom, and its drag as a share of the board's width, so phones may differ in size. */
export interface Look { zoom: number; x: number; y: number }
/**
 * A finger on one phone, for a pinch with one finger on each. x and y are its place on the board, from the middle, as
 * a share of the board's width. The phones lie side by side, so `inner` is how far it is from the edge towards the
 * other phone, and `down` how far from the top, in pixels, which are about as big on every phone.
 */
export interface Touch { x: number; y: number; inner: number; down: number }
/** The two phones' edges and the gap between them, about a centimetre. */
export const SEAM = 60;

/** What to tell the other phone of a finger here. `side` is this phone's: 0 left, 1 right. */
export const touchOf = (finger: Finger, side: 0 | 1, board: number, screen: number): Touch => ({
  x: finger.x / board, y: finger.y / board, inner: side ? finger.screen.x : screen - finger.screen.x, down: finger.screen.y,
});
/** The other phone's finger as if this screen went on past its edge. `side` is this phone's. */
export const fingerOf = (touch: Touch, side: 0 | 1, board: number, screen: number): Finger => ({
  x: touch.x * board, y: touch.y * board,
  screen: { x: side ? -SEAM - touch.inner : screen + SEAM + touch.inner, y: touch.down },
});

export interface Settings {
  /** Which side the second phone is on: 0 left, 1 right. */
  side: 0 | 1;
  cross: boolean;
  buttons: string;
  spots: string;
  look: Look;
  /** Goes up when a pinch with a finger on each phone starts and when it ends, so it is odd while one is on. */
  pinch: number;
}
export const pinching = (count: number) => count % 2 === 1;

/** `on` is the moment the press was made (see moment), so a late one can't act on a later turn. */
export type Tap =
  | { do: 'press'; act: string; arg: string; on: string }
  | { do: 'spot'; spot: Spot | null; on: string }
  /** In both of these `pinch` is the count this phone had seen, so that a late drag can't undo a pinch. */
  | { do: 'look'; look: Look; pinch: number }
  /** The one finger on the second phone's board, told a few times a second. Null: none, or more than one. */
  | { do: 'finger'; at: Touch | null; pinch: number }
  | { do: 'cross'; cross: boolean }
  | { do: 'swap' };

export const moment = (s: Screen) => `${s.game}:${s.seat}:${s.view.turn.number}:${s.view.turn.phase}:${s.view.setupStep}`;

/** Effects the second phone hasn't played yet. */
export const unplayed = (s: Screen, last: number) => s.effects.filter((e) => e.n > last);

type Loose = Record<string, unknown>;
const parse = (text: string): Loose | null => {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? (value as Loose) : null;
  } catch { return null; }
};
const words = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === 'string');
const numbers = (value: unknown, keys: string[]) =>
  typeof value === 'object' && value !== null && keys.every((k) => Number.isFinite((value as Loose)[k]));
const look = (value: unknown): value is Look => numbers(value, ['zoom', 'x', 'y']);
const touch = (value: unknown): value is Touch => numbers(value, ['x', 'y', 'inner', 'down']);
const spot = (value: unknown): value is Spot => {
  const s = value as Spot | null;
  return !!s && ['vertex', 'edge', 'hex'].includes(s.kind) && Number.isInteger(s.id) && s.id >= 0;
};

/** The frame, or null if it isn't one the game would have written. */
export function readFrame(text: string): Frame | null {
  const frame = parse(text);
  if (!frame || !Number.isFinite(frame.got)) return null;
  if (frame.screen === null) return frame as unknown as Frame;
  try {
    // Player names and log lines are the only free text; the screen escapes both.
    const { names, ui: { log, ...ui }, ...rest } = frame.screen as Screen;
    if (!words(names) || !words(log) || !plain(ui) || !plain(rest)) return null;
    if (!Number.isInteger(rest.seat) || !rest.view?.players?.[rest.seat] || !rest.view.turn || !Array.isArray(rest.effects)) return null;
    return frame as unknown as Frame;
  } catch { return null; }
}

export function readSettings(text: string): Settings | null {
  const s = parse(text) as Partial<Settings> | null;
  if (!s || (s.side !== 0 && s.side !== 1) || typeof s.cross !== 'boolean' || !look(s.look)) return null;
  if (typeof s.buttons !== 'string' || typeof s.spots !== 'string' || !plain([s.buttons, s.spots])) return null;
  if (!Number.isInteger(s.pinch)) return null;
  return s as Settings;
}

export function readTap(text: string): Tap | null {
  const tap = parse(text);
  switch (tap?.do) {
    case 'press': return typeof tap.act === 'string' && typeof tap.arg === 'string' && typeof tap.on === 'string' ? (tap as Tap) : null;
    case 'spot': return (tap.spot === null || spot(tap.spot)) && typeof tap.on === 'string' ? (tap as Tap) : null;
    case 'look': return look(tap.look) && Number.isInteger(tap.pinch) ? (tap as Tap) : null;
    case 'finger': return (tap.at === null || touch(tap.at)) && Number.isInteger(tap.pinch) ? (tap as Tap) : null;
    case 'cross': return typeof tap.cross === 'boolean' ? (tap as Tap) : null;
    case 'swap': return { do: 'swap' };
    default: return null;
  }
}

/* ---------- the connection between the two (duo-link.ts) ---------- */

export interface HostLink {
  code: string;
  screen(text: string): void;
  settings(text: string): void;
  close(): void;
}
export interface HostEvents {
  /** The second phone is there. */
  joined(): void;
  /** It unlinked. */
  left(): void;
  tap(text: string): void;
}
export interface MirrorLink {
  tap(text: string): void;
  close(): void;
}
export interface MirrorEvents {
  screen(text: string): void;
  settings(text: string): void;
  /** The first phone ended the link. */
  ended(): void;
}
/** Failures are thrown as Error with a code: noRoom, taken, sameTab, notSetUp or offline. */
export interface Link {
  /** A new code, or the earlier one again after a reload. */
  host(events: HostEvents, code?: string): Promise<HostLink>;
  mirror(code: string, events: MirrorEvents): Promise<MirrorLink>;
}
