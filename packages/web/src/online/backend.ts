/**
 * Online play behind one interface. server.ts talks to the self-hosted server, firebase.ts uses
 * Firebase with the host's browser as referee. Both hand the screen a normal Session.
 */
import type { Session } from '../session/session.ts';

/** `colors` says which of COLOR_CHOICES each player has. */
export interface Lobby {
  code: string; seat: number; names: string[]; colors: number[];
  /** True when the host's browser runs the game (Firebase); false when the self-hosted server does. */
  hostRefers: boolean;
}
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
}

/** Failures are thrown as Error with an error code from i18n as the message. */
export interface OnlineBackend {
  create(name: string, events: RoomEvents): Promise<OnlineRoom>;
  join(code: string, name: string, events: RoomEvents): Promise<OnlineRoom>;
  /** Take back the seat this tab held before a reload, if any. */
  resume(events: RoomEvents): Promise<OnlineRoom | null>;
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
