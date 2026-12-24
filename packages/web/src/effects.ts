/**
 * How every rule event looks: its log line and its animation. The engine only reports what
 * happened; change anything here (or in the Stage) without touching the rules.
 * The type below makes the build fail if an engine event has no entry. See docs/RULES.md.
 */
import { RESOURCES, type Card, type GameEvent, type Resource, type Resources } from '../../engine/src/index.ts';
import { t } from './i18n/index.ts';
import { resourceIcon as icon } from './render/icons.ts';

export type Anchor = { player: number } | { hex: number } | 'bank';

/** What effects can do on screen. Implemented in stage.ts. */
export interface Stage {
  name(player: number): string;
  color(player: number): string;
  /** icon: a character or our own SVG markup, never anything a player typed. */
  fly(from: Anchor, to: Anchor, icon: string, count?: number): void;
  banner(text: string, color?: string): void;
  /** The big call across the board when this person's own turn starts. */
  yourTurn(player: number): void;
  toast(text: string): void;
  /** Tells the person at this screen that they lost something. Stays long enough to read, and never needs motion. */
  loss(title: string, icon: string, text: string, color: string): void;
  dice(values: [number, number]): void;
  drop(kind: 'vertex' | 'edge', id: number): void;
  moveRaider(fromHex: number): void;
  glowTrails(player: number): void;
  shake(player: number): void;
  celebrate(): void;
}

type Of<T> = Extract<GameEvent, { type: T }>;
interface Effect<E> {
  rule: string; // section of docs/RULES.md
  log?: (e: E, stage: Stage) => string | null;
  /** seat: the one this screen plays for. */
  play?: (e: E, stage: Stage, seat: number) => void;
}

const list = (r: Partial<Resources>) => RESOURCES.filter((k) => r[k]).map((k) => `${r[k]} ${t(`res.${k}`)}`).join(', ');
const names = (rs: Resource[]) => rs.map((r) => t(`res.${r}`)).join(', ');
const cardName = (c: Card) => t(`card.${c}`);
const eachResource = (r: Partial<Resources>, f: (k: Resource, n: number) => void) =>
  RESOURCES.forEach((k) => r[k] && f(k, r[k]!));

export const EFFECTS: { [K in GameEvent['type']]: Effect<Of<K>> } = {
  diceRolled: {
    rule: 'R4.1',
    log: (e, s) => t('log.diceRolled', { name: s.name(e.player), sum: e.dice[0] + e.dice[1] }),
    play: (e, s) => s.dice(e.dice),
  },
  produced: {
    rule: 'R5',
    log: (e, s) => e.gains.length
      ? t('log.produced', { list: e.gains.map((g) => t('log.gain', { name: s.name(g.player), n: g.amount, res: t(`res.${g.resource}`) })).join(', ') })
      : null,
    play: (e, s) => e.gains.forEach((g) => s.fly({ hex: g.hex }, { player: g.player }, icon(g.resource), g.amount)),
  },
  shortage: {
    rule: 'R5.3',
    log: (e) => t('log.shortage', { res: t(`res.${e.resource}`) }),
    play: (e, s) => s.toast(t('log.shortage', { res: t(`res.${e.resource}`) })),
  },
  setupResources: {
    rule: 'R3.4',
    log: (e, s) => t('log.setupResources', { name: s.name(e.player), list: names(e.gains.map((g) => g.resource)) }),
    play: (e, s) => e.gains.forEach((g) => s.fly({ hex: g.hex }, { player: e.player }, icon(g.resource))),
  },
  discardRequired: {
    rule: 'R9.2',
    log: () => t('log.discardRequired'),
    play: (e, s) => { s.banner(t('log.discardRequired'), '#33303d'); e.players.forEach((p) => s.shake(p)); },
  },
  discarded: {
    rule: 'R9.2',
    log: (e, s) => t('log.discarded', { name: s.name(e.player), n: e.count }),
    play: (e, s) => s.fly({ player: e.player }, 'bank', '🂠', e.count),
  },
  raiderMoved: {
    rule: 'R10.1',
    log: (e, s) => t('log.raiderMoved', { name: s.name(e.player) }),
    play: (e, s) => s.moveRaider(e.from),
  },
  stole: {
    rule: 'R10.2',
    log: (e, s) => e.resource
      ? t('log.stoleOwn', { name: s.name(e.player), other: s.name(e.victim), res: t(`res.${e.resource}`) })
      : t('log.stole', { name: s.name(e.player), other: s.name(e.victim) }),
    play: (e, s, seat) => {
      s.shake(e.victim);
      s.fly({ player: e.victim }, { player: e.player }, e.resource ? icon(e.resource) : '❔');
      // Only the thief and the victim are told the resource, and the victim is the one who should see it.
      if (e.resource && e.victim === seat) s.loss(t('robbed.title', { name: s.name(e.player) }), icon(e.resource), t('robbed.lost', { res: t(`res.${e.resource}`) }), s.color(e.player));
    },
  },
  trailBuilt: {
    rule: 'R6.2',
    log: (e, s) => t('log.trailBuilt', { name: s.name(e.player) }),
    play: (e, s) => s.drop('edge', e.edge),
  },
  settlementBuilt: {
    rule: 'R6.3',
    log: (e, s) => t('log.settlementBuilt', { name: s.name(e.player) }),
    play: (e, s) => s.drop('vertex', e.vertex),
  },
  cityBuilt: {
    rule: 'R6.5',
    log: (e, s) => t('log.cityBuilt', { name: s.name(e.player) }),
    play: (e, s) => s.drop('vertex', e.vertex),
  },
  cardBought: {
    rule: 'R8.1',
    log: (e, s) => t('log.cardBought', { name: s.name(e.player) }),
    play: (e, s) => s.fly('bank', { player: e.player }, '🂠'),
  },
  cardPlayed: {
    rule: 'R8.2',
    log: (e, s) => t('log.cardPlayed', { name: s.name(e.player), card: cardName(e.card) }),
    play: (e, s) => s.banner(t('log.cardPlayed', { name: s.name(e.player), card: cardName(e.card) }), s.color(e.player)),
  },
  windfallTaken: {
    rule: 'R8.6',
    log: (e, s) => t('log.windfallTaken', { name: s.name(e.player), list: names(e.resources) }),
    play: (e, s) => e.resources.forEach((r) => s.fly('bank', { player: e.player }, icon(r))),
  },
  cornerTaken: {
    rule: 'R8.7',
    log: (e, s) => t('log.cornerTaken', { name: s.name(e.player), res: t(`res.${e.resource}`), n: e.taken.reduce((n, x) => n + x.amount, 0) }),
    play: (e, s) => e.taken.forEach((x) => { s.shake(x.from); s.fly({ player: x.from }, { player: e.player }, icon(e.resource), x.amount); }),
  },
  bankTraded: {
    rule: 'R7.5',
    log: (e, s) => t('log.bankTraded', { name: s.name(e.player), n: e.ratio, res: t(`res.${e.give}`), other: t(`res.${e.receive}`) }),
    play: (e, s) => { s.fly({ player: e.player }, 'bank', icon(e.give), e.ratio); s.fly('bank', { player: e.player }, icon(e.receive)); },
  },
  tradeOffered: {
    rule: 'R7.1',
    log: (e, s) => t('log.tradeOffered', { name: s.name(e.player), give: list(e.give), get: list(e.want) }),
  },
  tradeResponded: {
    rule: 'R7.2',
    log: (e, s) => t('log.tradeResponded', { name: s.name(e.player) }),
  },
  tradeCompleted: {
    rule: 'R7.2',
    log: (e, s) => t('log.tradeCompleted', { name: s.name(e.player), other: s.name(e.partner) }),
    play: (e, s) => {
      eachResource(e.give, (k, n) => s.fly({ player: e.player }, { player: e.partner }, icon(k), n));
      eachResource(e.want, (k, n) => s.fly({ player: e.partner }, { player: e.player }, icon(k), n));
    },
  },
  tradeCancelled: {
    rule: 'R7.2',
    log: (e, s) => t('log.tradeCancelled', { name: s.name(e.player) }),
  },
  longestTrailChanged: {
    rule: 'R11',
    log: (e, s) => e.player === null ? t('log.longestTrailLost') : t('log.longestTrailChanged', { name: s.name(e.player), n: e.length }),
    play: (e, s) => {
      if (e.player === null) return s.toast(t('log.longestTrailLost'));
      s.glowTrails(e.player);
      s.banner(t('log.longestTrailChanged', { name: s.name(e.player), n: e.length }), s.color(e.player));
    },
  },
  strongestGuardChanged: {
    rule: 'R12',
    log: (e, s) => t('log.strongestGuardChanged', { name: s.name(e.player) }),
    play: (e, s) => s.banner(t('log.strongestGuardChanged', { name: s.name(e.player) }), s.color(e.player)),
  },
  turnStarted: {
    rule: 'R4',
    log: (e, s) => t('log.turnStarted', { name: s.name(e.player) }),
    play: (e, s) => s.banner(t('log.turnStarted', { name: s.name(e.player) }), s.color(e.player)),
  },
  gameWon: {
    rule: 'R13',
    log: (e, s) => t('log.gameWon', { name: s.name(e.player), n: e.points }),
    play: (_e, s) => s.celebrate(),
  },
};

export function runEffects(events: GameEvent[], stage: Stage, log: string[], seat: number) {
  for (const event of events) {
    const effect = EFFECTS[event.type] as Effect<GameEvent>;
    const line = effect.log?.(event, stage);
    if (line) log.push(line);
    effect.play?.(event, stage, seat);
  }
}
