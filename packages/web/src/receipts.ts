/**
 * What a hand just received, for the "+2" beside each resource (ui.ts draws it). Only what comes in is kept, not what goes
 * out. A receipt waits until its player sees their hand, so nobody misses one while the device is passed on.
 */
import { RESOURCES, type GameEvent, type PlayerId, type Resource, type Resources } from '../../engine/src/index.ts';

/** How long a receipt stays on screen, in milliseconds. */
export const SHOWN_FOR = 5000;

export interface Receipt { player: PlayerId; resource: Resource; amount: number }

/** Everything that came into somebody's hand. A stolen resource this screen may not know is left out. */
export function receipts(events: GameEvent[]): Receipt[] {
  return events.flatMap((e): Receipt[] => {
    const all = (player: PlayerId, got: Partial<Resources>) =>
      RESOURCES.flatMap((resource) => (got[resource] ? [{ player, resource, amount: got[resource] }] : []));
    switch (e.type) {
      case 'produced': return e.gains.map(({ player, resource, amount }) => ({ player, resource, amount }));
      case 'setupResources': return e.gains.map(({ resource }) => ({ player: e.player, resource, amount: 1 }));
      case 'stole': return e.resource ? [{ player: e.player, resource: e.resource, amount: 1 }] : [];
      case 'windfallTaken': return e.resources.map((resource) => ({ player: e.player, resource, amount: 1 }));
      case 'cornerTaken': return e.taken.map(({ amount }) => ({ player: e.player, resource: e.resource, amount }));
      case 'bankTraded': return [{ player: e.player, resource: e.receive, amount: 1 }];
      case 'tradeCompleted': return [...all(e.partner, e.give), ...all(e.player, e.want)];
      default: return [];
    }
  });
}

/**
 * On a shared screen the log hides what was stolen, but the thief sees their own hand: name the resource that went up in it.
 * Only for the player this screen acts for, with their hand from just before.
 */
export function ownTheft(events: GameEvent[], player: PlayerId, before: Resources, after: Resources): GameEvent[] {
  return events.map((e) => e.type === 'stole' && e.player === player && !e.resource
    ? { ...e, resource: RESOURCES.find((r) => after[r] > before[r]) ?? null } : e);
}

export class Receipts {
  /** since: when it was first seen, or null while it waits. */
  private kept = new Map<string, { amount: number; since: number | null }>();

  /** More of the same resource while the last is still showing adds up, and starts its time again. */
  note(events: GameEvent[], now: number) {
    for (const { player, resource, amount } of receipts(events)) {
      if (!amount) continue;
      const key = `${player}:${resource}`, before = this.kept.get(key);
      const over = !before || (before.since !== null && now - before.since >= SHOWN_FOR);
      this.kept.set(key, { amount: amount + (over ? 0 : before.amount), since: null });
    }
  }

  /** Call when this player's hand is on screen: what to show beside a resource, and for how long it has been there. */
  show(player: PlayerId, resource: Resource, now: number): { amount: number; age: number } | null {
    const key = `${player}:${resource}`, receipt = this.kept.get(key);
    if (!receipt) return null;
    receipt.since ??= now;
    const age = now - receipt.since;
    if (age < SHOWN_FOR) return { amount: receipt.amount, age };
    this.kept.delete(key);
    return null;
  }
}
