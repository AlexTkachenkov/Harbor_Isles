/**
 * Online play behind one interface. server.ts talks to the self-hosted server, firebase.ts uses
 * Firebase with the host's browser as referee. Both hand the screen a normal Session.
 */
import type { Session } from '../session/session.ts';

export interface Lobby { code: string; seat: number; names: string[] }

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
