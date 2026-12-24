/**
 * Online play behind one interface. server.ts talks to the self-hosted server, firebase.ts uses
 * Firebase with the host's browser as referee. Both hand the screen a normal Session.
 */
import type { Session } from '../session/session.ts';

/** `colors` says which of COLOR_CHOICES each player has. */
export interface Lobby { code: string; seat: number; names: string[]; colors: number[] }
/** What a player may change about themselves until the game starts. */
export interface Profile { name?: string; color?: number }

export interface RoomEvents {
  /** Who is in the room, until the game starts. */
  lobby(lobby: Lobby): void;
  /** Called once, when the game is on. */
  session(session: Session): void;
  /** The room no longer exists. */
  gone(): void;
}

export interface OnlineRoom {
  /** Host only. */
  start(): Promise<void>;
  /** Change this player's own name or colour. Refused once the game has started. */
  change(profile: Profile): Promise<void>;
  leave(): void;
  /** Give this seat to another device, by its user id. Afterwards this device is out of the room. Missing where it can't be done this way. */
  handOver?(to: string): Promise<void>;
}

/** What moves to another device: the game saved on this one, as text, or the seat in an online room. */
export type Moving = { saved: string } | { room: OnlineRoom };
/** A game waiting for the other device, under a code that works once and for a few minutes. */
export interface MoveOffer { code: string; close(): void }
export interface MoveEvents {
  /** The other device has the game. */
  done(): void;
  /** It didn't work out, with an error code. The game is still here. */
  failed(code: string): void;
}

/** Failures are thrown as Error with an error code from i18n as the message. */
export interface OnlineBackend {
  create(name: string, events: RoomEvents): Promise<OnlineRoom>;
  join(code: string, name: string, events: RoomEvents): Promise<OnlineRoom>;
  /** Take back the seat this tab held before a reload, if any. */
  resume(events: RoomEvents): Promise<OnlineRoom | null>;
  /** Move a game to another device (move.ts). `what` is asked for when that device is there. Missing where it isn't possible. */
  move?: {
    /** Whether a game saved on this device can move too, or only online seats. */
    saves: boolean;
    offer(what: () => Moving, events: MoveEvents): Promise<MoveOffer>;
    /** Whether this code belongs to a moving game and not to a room to join. */
    waits(code: string): Promise<boolean>;
    take(code: string, events: RoomEvents): Promise<Moving>;
  };
}

const KEY = 'harbor-isles.ticket';
export function keepTicket<T>(ticket: T | null) {
  try {
    if (ticket) sessionStorage.setItem(KEY, JSON.stringify(ticket));
    else sessionStorage.removeItem(KEY);
  } catch { /* a refresh will lose the seat */ }
}
export function keptTicket<T>(): T | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as T | null; } catch { return null; }
}
