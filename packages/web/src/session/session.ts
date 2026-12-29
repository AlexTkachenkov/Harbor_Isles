/**
 * The UI only talks to a Session. Pass-and-play (local.ts) runs the engine in this browser;
 * online sessions (self-hosted server, later Firebase) implement the same interface and send
 * only this seat's redacted view.
 */
import type { Action, GameEvent, GameState, PlayerId } from '../../../engine/src/index.ts';
import type { Chat } from './chat.ts';

export interface Session {
  readonly names: string[];
  /** Which of COLOR_CHOICES each seat has, for online games. */
  readonly colors?: number[];
  /** The join code, for online games. */
  readonly code?: string;
  /** What the players say to each other, for online games in the beta (edition.ts). */
  readonly chat?: Chat;
  /** The seat this screen is acting for right now. */
  seat(): PlayerId;
  /** True if this screen may act for that seat. */
  controls(player: PlayerId): boolean;
  /** The game as this seat may see it. */
  view(): GameState;
  legal(): Action[];
  /** Resolves to an error code, or null when accepted. */
  send(action: Action): Promise<string | null>;
  subscribe(listener: (events: GameEvent[]) => void): void;
}
