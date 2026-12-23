import { apply, createGame, legalActions, viewFor, type Action, type GameEvent, type GameState } from '../../../engine/src/index.ts';
import type { Session } from './session.ts';

export interface Saved { names: string[]; hide: boolean; state: GameState }

/** Everyone shares one screen. */
export class LocalSession implements Session {
  private listeners: ((events: GameEvent[]) => void)[] = [];
  private state: GameState;
  readonly names: string[];
  readonly hide: boolean;
  private save: (saved: Saved) => void;

  constructor(saved: Saved, save: (saved: Saved) => void) {
    this.state = saved.state;
    this.names = saved.names;
    this.hide = saved.hide;
    this.save = save;
    save(saved);
  }

  static create(names: string[], hide: boolean, save: (saved: Saved) => void): LocalSession {
    const seed = crypto.getRandomValues(new Uint32Array(4)).join('-');
    return new LocalSession({ names, hide, state: createGame({ players: names.length, seed }) }, save);
  }

  seat() {
    const s = this.state;
    return s.turn.phase === 'discard' ? Number(Object.keys(s.discards)[0]) : s.turn.player;
  }
  controls() { return true; }
  view() { return viewFor(this.state, this.seat()); }
  legal() { return legalActions(this.state, this.seat()); }
  async send(action: Action) {
    const result = apply(this.state, action);
    if (!result.ok) return result.error;
    this.state = result.state;
    this.save({ names: this.names, hide: this.hide, state: this.state });
    for (const listener of this.listeners) listener(result.events);
    return null;
  }
  subscribe(listener: (events: GameEvent[]) => void) { this.listeners.push(listener); }
}
