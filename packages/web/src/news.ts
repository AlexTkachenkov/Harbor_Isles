/**
 * What each player won and lost since their last turn, for the line above the hand that stays when the animations are
 * over. It is built only from the events this screen was sent, so it holds nothing the player may not know: a card
 * whose kind was hidden stays an unknown one. What a player paid to build or buy is left out.
 */
import { RESOURCES, type GameEvent, type PlayerId, type Resource, type Resources } from '../../engine/src/index.ts';

/** A resource, or one whose kind this screen wasn't told. */
export type Item = Resource | 'unknown';
export const ITEMS: readonly Item[] = [...RESOURCES, 'unknown'];
export type Amounts = Partial<Record<Item, number>>;
export type Cause = 'start' | 'roll' | 'raider' | 'discard' | 'trade' | 'bank' | 'windfall' | 'corner';
/** One thing that happened: a roll, a robbery, a trade. `other` is the player on the other side, if there is one. */
export interface NewsLine { cause: Cause; other: PlayerId | null; got: Amounts; lost: Amounts }

const add = (to: Amounts, more: Amounts) => {
  for (const item of ITEMS) {
    const n = more[item];
    if (n) to[item] = (to[item] ?? 0) + n;
  }
};

export class News {
  /** By player, newest first. */
  private lines = new Map<PlayerId, NewsLine[]>();
  private turn: PlayerId | null = null;
  private discarding: { player: PlayerId; resources: Partial<Resources> } | null = null;

  /** `turn`: whose turn it is when this screen opens. */
  constructor(turn: PlayerId | null = null) { this.turn = turn; }

  of(player: PlayerId): NewsLine[] { return this.lines.get(player) ?? []; }

  /** Put in what another screen on the same seat had. */
  set(player: PlayerId, lines: NewsLine[]) { this.lines.set(player, lines); }

  /** Everyone is only told how many cards went, so the screen that picks them says which. */
  willDiscard(player: PlayerId, resources: Partial<Resources>) { this.discarding = { player, resources }; }

  add(events: GameEvent[]) {
    for (const e of events) this.one(e);
  }

  /** The same thing from the same player adds up in one line, which becomes the newest. */
  private tell(player: PlayerId, cause: Cause, got: Amounts, lost: Amounts = {}, other: PlayerId | null = null) {
    const before = this.of(player);
    const same = before.find((l) => l.cause === cause && l.other === other);
    const line: NewsLine = { cause, other, got: { ...same?.got }, lost: { ...same?.lost } };
    add(line.got, got);
    add(line.lost, lost);
    this.lines.set(player, [line, ...before.filter((l) => l !== same)]);
  }

  private one(e: GameEvent) {
    switch (e.type) {
      case 'turnStarted':
        // A player's news lasts through their own turn and makes room when it ends.
        if (this.turn !== null && this.turn !== e.player) this.lines.delete(this.turn);
        this.turn = e.player;
        break;
      case 'setupResources':
        for (const g of e.gains) this.tell(e.player, 'start', { [g.resource]: 1 });
        break;
      case 'produced':
        for (const g of e.gains) this.tell(g.player, 'roll', { [g.resource]: g.amount });
        break;
      case 'stole': {
        const what = { [e.resource ?? 'unknown']: 1 };
        this.tell(e.player, 'raider', what, {}, e.victim);
        this.tell(e.victim, 'raider', {}, what, e.player);
        break;
      }
      case 'discarded': {
        const mine = this.discarding?.player === e.player ? this.discarding : null;
        this.tell(e.player, 'discard', {}, mine?.resources ?? { unknown: e.count });
        if (mine) this.discarding = null;
        break;
      }
      case 'bankTraded':
        this.tell(e.player, 'bank', { [e.receive]: 1 }, { [e.give]: e.ratio });
        break;
      case 'tradeCompleted':
        this.tell(e.player, 'trade', e.want, e.give, e.partner);
        this.tell(e.partner, 'trade', e.give, e.want, e.player);
        break;
      case 'windfallTaken':
        for (const r of e.resources) this.tell(e.player, 'windfall', { [r]: 1 });
        break;
      case 'cornerTaken':
        for (const x of e.taken) {
          this.tell(e.player, 'corner', { [e.resource]: x.amount });
          this.tell(x.from, 'corner', {}, { [e.resource]: x.amount }, e.player);
        }
        break;
    }
  }
}
