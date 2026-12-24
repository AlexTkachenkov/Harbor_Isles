import { apply, createGame, eventsFor, legalActions, openOffers, viewFor, type Action, type GameEvent, type GameState } from '../../../engine/src/index.ts';
import { BOTS, type Difficulty } from '../../../ai/src/index.ts';
import type { Save } from './saves.ts';
import type { Session } from './session.ts';

/** difficulty set = solo game: seat 0 is the person, the rest are AI. */
export interface Saved { names: string[]; hide: boolean; state: GameState; difficulty?: Difficulty; color?: number }

/** The engine runs in this browser: everyone on one screen, or one person against the AI. */
export class LocalSession implements Session {
  private listeners: ((events: GameEvent[]) => void)[] = [];
  private saved: Saved;
  private save: Save;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(saved: Saved, save: Save) {
    this.saved = saved;
    this.save = save;
    save(saved);
  }

  static create(names: string[], options: { hide: boolean; difficulty?: Difficulty; color?: number }, save: Save): LocalSession {
    const seed = crypto.getRandomValues(new Uint32Array(4)).join('-');
    return new LocalSession({ names, ...options, state: createGame({ players: names.length, seed }) }, save);
  }

  get names() { return this.saved.names; }
  get hide() { return this.saved.hide; }
  /** Which colour the person picked (solo games). */
  get color() { return this.saved.color ?? 0; }
  private get solo() { return this.saved.difficulty !== undefined; }

  seat() {
    const s = this.saved.state;
    if (this.solo) return 0;
    return s.turn.phase === 'discard' ? Number(Object.keys(s.discards)[0]) : s.turn.player;
  }
  controls(player: number) { return !this.solo || player === 0; }
  view() { return viewFor(this.saved.state, this.seat()); }
  legal() { return legalActions(this.saved.state, this.seat()); }
  async send(action: Action) { return this.run(action); }
  subscribe(listener: (events: GameEvent[]) => void) { this.listeners.push(listener); }

  private run(action: Action): string | null {
    const result = apply(this.saved.state, action);
    if (!result.ok) return result.error;
    const next = { ...this.saved, state: result.state };
    // Another tab plays this game now, so this move doesn't count. The page goes back to its menu.
    if (!this.save(next)) return null;
    this.saved = next;
    // The log is on a shared screen (or the person's own): hide what they shouldn't see.
    const events = eventsFor(result.events, this.solo ? 0 : null);
    for (const listener of this.listeners) listener(events);
    const slow = result.events.some((e) => e.type === 'diceRolled' || e.type === 'turnStarted');
    this.wake(slow ? 1400 : 750);
    return null;
  }

  /** The AI seat that has to do something now, if any. */
  private botToMove(): number | undefined {
    const s = this.saved.state;
    if (!this.solo || s.winner !== null) return undefined;
    if (s.turn.phase === 'discard') return Object.keys(s.discards).map(Number).find((p) => p !== 0);
    for (const offer of openOffers(s)) {
      const unanswered = s.players.findIndex((_, p) => p !== 0 && p !== s.turn.player && !offer.responses[p]);
      if (unanswered >= 0) return unanswered;
    }
    return s.turn.player !== 0 ? s.turn.player : undefined;
  }

  /** Let the AI take its next step after a pause. Also call once after the screen is ready. */
  wake(delay = 900) {
    clearTimeout(this.timer);
    const seat = this.botToMove();
    if (seat === undefined) return;
    this.timer = setTimeout(() => {
      const action = BOTS[this.saved.difficulty!]().choose(viewFor(this.saved.state, seat), seat);
      if (action) this.run(action);
    }, delay);
  }

  stop() { clearTimeout(this.timer); }
}
