/** Panels, buttons and dialogs. Reads the session's view and legal actions; holds no rules of its own. */
import {
  RESOURCES, canPlay, cardCount, handCount, total, totalPoints, tradeRatio,
  type Action, type Card, type ChatMessage, type GameState, type Resource, type Resources,
} from '../../engine/src/index.ts';
import { ChatBox, chatLine, speakers } from './chat-box.ts';
import { display, displayLocked, type Display } from './display.ts';
import { runEffects, type Stage } from './effects.ts';
import { t } from './i18n/index.ts';
import { ITEMS, News, type Amounts, type NewsLine } from './news.ts';
import { patch } from './patch.ts';
import type { Highlights, Renderer, Spot } from './render/renderer.ts';
import { progress } from './session/saves.ts';
import type { Session } from './session/session.ts';
import { createStage } from './stage.ts';
import { resourceIcon } from './render/icons.ts';
import { pointsShown } from './points.ts';
import { PLAYER_COLORS, RESOURCE_COLORS } from './theme.ts';
import { appearance, setAppearance, type Appearance } from './appearance.ts';
import { cursor, setCursor, type Cursor } from './cursor.ts';
import { animations, setAnimations, showAnimations } from './motion.ts';
import { ownTheft, Receipts, SHOWN_FOR } from './receipts.ts';
import { ownTurn, showTurnSign } from './turn-sign.ts';
import { setVisuals, showVisuals, visuals, type Visuals } from './visuals.ts';

type Mode = 'trail' | 'settlement' | 'city' | null;
type Dialog = 'trade' | 'cards' | 'corner' | 'windfall' | 'log' | 'menu' | 'settings' | 'leave' | null;
/** How this screen takes part: on this device, or hosting or joining an online game. */
export type Role = 'local' | 'host' | 'guest';
export interface Exits {
  /** Go to the main menu and keep the game. */
  menu(): void;
  /** Give the game up. */
  leave(): void;
  /** Go on with the same game in the other display. */
  display(next: Display): void;
}
/** A board that brings its own effects layer: the stereo pair, which draws everything twice. */
export interface PairedBoard extends Pick<Renderer, 'update' | 'hit'> {
  createStage(names: () => string[], view: () => GameState): Stage;
}
type Counts = Record<Resource, number>;
/** What a screen has open and picked, beyond what the game says. A second phone on the seat copies it. */
export interface Shared {
  visuals: Visuals;
  /** Missing from a first phone still on an older page. */
  animations?: boolean;
  mode: Mode; dialog: Dialog; ghost: Spot | null; tab: 'bank' | 'players';
  give: Counts; want: Counts; bankGive: Resource | null; counterFor: number | null; seenSeat: number | null;
  log: string[];
  /** This seat's news. Missing from a first phone still on an older page. */
  news?: NewsLine[];
  /** Everybody's news, when only the display on this device changes. Never sent to another one. */
  allNews?: News;
  /** What is being written, for the same. */
  chat?: ChatBox | null;
}
/** Lines of the log kept while people talk. */
const LOG_KEPT = 1000;
const zero = (): Counts => ({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 0 });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const $ = (id: string) => document.getElementById(id)!;

export class GameUI {
  private mode: Mode = null;
  private dialog: Dialog = null;
  private ghost: Spot | null = null;
  private tab: 'bank' | 'players' = 'bank';
  private give = zero();
  private want = zero();
  private bankGive: Resource | null = null;
  private counterFor: number | null = null;
  private seenSeat: number | null = null;
  private stage: Stage;
  private log: string[] = [];
  private news: News;
  private busy = false;
  /** Online games only. */
  private chat: ChatBox | null = null;
  private receipts = new Receipts();
  /** The hand as last drawn, and whose it is. */
  private hand: { seat: number; resources: Resources } | null = null;

  private suspended = false;
  /** Another screen has taken this one's place (see retire). */
  private retired = false;
  /** It is the turn of the one person at this screen. */
  private ownTurn = false;

  /** `open` is what another screen of the same game had open (see retire). */
  constructor(private session: Session, private renderer: Renderer | PairedBoard, private hideHands: boolean, readonly role: Role, private exits: Exits, open?: Shared) {
    const names = () => session.names, view = () => session.view();
    this.stage = 'createStage' in renderer ? renderer.createStage(names, view) : createStage($('fx'), renderer, names, view);
    this.news = new News(session.view().turn.player);
    session.subscribe((events) => {
      if (this.retired) return;
      this.ghost = null;
      const seat = session.seat(), hand = this.hand;
      const known = hand?.seat === seat ? ownTheft(events, seat, hand.resources, session.view().players[seat]!.resources) : events;
      this.receipts.note(known, performance.now());
      this.news.add(known);
      const before = this.ownTurn;
      this.render();
      runEffects(events, this.stage, this.log);
      this.renderLog();
      // The turns of the setup have no event of their own.
      if (!before || events.some((e) => e.type === 'turnStarted')) this.callTurn();
    });
    this.startChat(open?.chat);
    // Only the display changed: nothing is new, so the turn isn't called again.
    if (open) this.adopt(open);
    else {
      this.render();
      this.callTurn();
    }
  }

  private callTurn() {
    if (this.ownTurn) this.stage.yourTurn(this.session.seat());
  }

  /** `before` is the chat box of the screen this one replaces: what was being typed goes on here. */
  private startChat(before?: ChatBox | null) {
    // Belongs to this game, so an earlier game's box hears nothing any more.
    for (const place of [$('log'), $('modal')]) place.oninput = place.onkeydown = null;
    const { chat } = this.session;
    if (!chat) return;
    const box = this.chat = before ?? new ChatBox(chat);
    const names = speakers(this.session.names);
    const line = (m: ChatMessage) => chatLine(m, this.session.seat(), names);
    // Another screen's log has them already (see adopt).
    if (!before) this.log.push(...chat.all().map(line));
    chat.subscribe((news, old) => {
      if (this.retired) return;
      this.log.push(...news.map(line));
      this.log.splice(0, this.log.length - LOG_KEPT);
      const others = news.filter((m) => m.from !== this.session.seat());
      // On a phone and in stereo the log is out of sight until it is opened.
      if (!old && others.length && this.dialog !== 'log' && !$('log').offsetParent) {
        box.unread += others.length;
        this.stage.toast(line(others.at(-1)!));
      }
      this.showChat();
    });
    for (const place of [$('log'), $('modal')]) {
      place.oninput = (e) => {
        const input = e.target as HTMLInputElement;
        if (input.dataset.id !== 'chat') return;
        box.draft = input.value;
        // The stereo pair repeats what is typed in its other copy.
        if (this.dialog === 'log') this.render();
      };
      place.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing && (e.target as HTMLElement).dataset.id === 'chat') void this.say();
      };
    }
    this.renderLog();
  }

  private async say() {
    const error = await this.chat!.send();
    if (error) this.stage.toast(t(`error.${error}`).startsWith('error.') ? t('error.generic') : t(`error.${error}`));
    this.showChat();
  }

  private showChat() {
    this.render();
    this.renderLog();
  }

  /** The place to write, or nothing in a game that has no chat. */
  private chatHtml() { return this.chat?.html(this.session.seat(), speakers(this.session.names).map(esc), esc) ?? ''; }

  share(): Shared {
    const { mode, dialog, ghost, tab, give, want, bankGive, counterFor, seenSeat } = this;
    return { visuals: visuals(), animations: animations(), mode, dialog, ghost, tab, give, want, bankGive, counterFor, seenSeat, log: this.log.slice(-40), news: this.news.of(this.session.seat()) };
  }

  /** This screen is done. The answer is what it had open, for the new one. */
  retire(): Shared {
    this.retired = true;
    return { ...this.share(), animations: undefined, log: this.log, allNews: this.news, chat: this.chat };
  }

  /** Show what another screen on this seat is showing. */
  adopt(shared: Shared) {
    showVisuals(shared.visuals);
    if (shared.animations !== undefined) showAnimations(shared.animations);
    this.mode = shared.mode;
    this.dialog = shared.dialog;
    this.ghost = shared.ghost;
    this.tab = shared.tab;
    this.give = { ...zero(), ...shared.give };
    this.want = { ...zero(), ...shared.want };
    this.bankGive = shared.bankGive ?? null;
    this.counterFor = shared.counterFor ?? null;
    this.seenSeat = shared.seenSeat ?? null;
    this.log = [...shared.log];
    if (shared.allNews instanceof News) this.news = shared.allNews;
    else if (shared.news) this.news.set(this.session.seat(), shared.news);
    this.render();
    this.renderLog();
  }

  private async send(action: Action): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    if (action.type === 'discard') this.news.willDiscard(action.player, action.resources);
    const error = await this.session.send(action);
    this.busy = false;
    if (error) {
      const text = t(`error.${error}`);
      this.stage.toast(text.startsWith('error.') ? t('error.generic') : text);
    }
    return !error;
  }

  /* ---------- board taps ---------- */

  private highlights(s: GameState): Highlights {
    const out: Highlights = { vertices: [], edges: [], hexes: [] };
    if (this.covered(s)) return out;
    const phase = s.turn.phase;
    for (const a of this.session.legal()) {
      if (a.type === 'placeSettlement' && (phase === 'setupSettlement' || this.mode === 'settlement')) out.vertices.push(a.vertex);
      if (a.type === 'upgradeToCity' && this.mode === 'city') out.vertices.push(a.vertex);
      if (a.type === 'placeTrail' && (phase !== 'main' || this.mode === 'trail')) out.edges.push(a.edge);
      if (a.type === 'moveRaider') out.hexes.push(a.hex);
    }
    return out;
  }

  /** First tap previews, second tap on the same spot confirms. */
  tap(x: number, y: number) {
    this.tapSpot(this.renderer.hit(x, y));
  }

  tapSpot(spot: Spot | null) {
    const s = this.session.view();
    if (!spot) {
      this.ghost = null;
      return this.render();
    }
    if (this.ghost?.kind !== spot.kind || this.ghost.id !== spot.id) {
      this.ghost = spot;
      return this.render();
    }
    const player = this.session.seat();
    const action: Action =
      spot.kind === 'hex' ? { type: 'moveRaider', player, hex: spot.id }
      : spot.kind === 'edge' ? { type: 'placeTrail', player, edge: spot.id }
      : this.mode === 'city' && s.turn.phase === 'main' ? { type: 'upgradeToCity', player, vertex: spot.id }
      : { type: 'placeSettlement', player, vertex: spot.id };
    this.ghost = null;
    this.mode = null;
    void this.send(action);
  }

  /* ---------- buttons ---------- */

  async click(el: HTMLElement) {
    const { act, arg = '' } = el.dataset;
    const s = this.session.view();
    const player = this.session.seat();
    switch (act) {
      case 'roll': await this.send({ type: 'rollDice', player }); break;
      case 'mode': this.mode = this.mode === arg ? null : (arg as Mode); this.ghost = null; break;
      case 'buy': await this.send({ type: 'buyCard', player }); break;
      case 'end': this.mode = null; this.dialog = null; await this.send({ type: 'endTurn', player }); break;
      case 'chatTo': this.chat?.next(player, s.players.length); this.renderLog(); break;
      case 'say': if (this.chat) await this.say(); break;
      case 'open': this.dialog = arg as Dialog; this.resetPickers(); this.mode = null; break;
      case 'display': return this.exits.display(arg as Display);
      case 'look': setVisuals(arg as Visuals); break;
      case 'motion': setAnimations(arg === 'on'); break;
      case 'appearance': setAppearance(arg as Appearance); break;
      case 'pointer': setCursor(arg as Cursor); break;
      case 'close': this.dialog = null; this.counterFor = null; break;
      case 'tab': this.tab = arg as 'bank' | 'players'; this.resetPickers(); break;
      case 'ready': this.seenSeat = player; break;
      case 'mainMenu': this.dialog = null; return this.exits.menu();
      case 'askLeave': this.dialog = 'leave'; break;
      case 'quit': return this.exits.leave();
      case 'play': {
        const card = arg as Card;
        this.dialog = null;
        if (card === 'guard') await this.send({ type: 'playGuard', player });
        if (card === 'trailblazing') await this.send({ type: 'playTrailblazing', player });
        if (card === 'windfall' || card === 'corner') { this.resetPickers(); this.dialog = card; }
        break;
      }
      case 'corner': this.dialog = null; await this.send({ type: 'playCorner', player, resource: arg as Resource }); break;
      case 'windfall': {
        const picked = RESOURCES.flatMap((r) => Array<Resource>(this.want[r]).fill(r));
        if (await this.send({ type: 'playWindfall', player, resources: picked })) this.dialog = null;
        break;
      }
      case 'step': {
        const [which, resource, delta] = arg.split(':') as ['give' | 'want', Resource, string];
        this[which][resource] = Math.max(0, this[which][resource] + Number(delta));
        break;
      }
      case 'discard': if (await this.send({ type: 'discard', player, resources: this.give })) this.resetPickers(); break;
      case 'steal': await this.send({ type: 'steal', player, victim: Number(arg) }); break;
      case 'bankGive': this.bankGive = arg as Resource; break;
      case 'bankGet':
        if (this.bankGive) await this.send({ type: 'bankTrade', player, give: this.bankGive, receive: arg as Resource });
        break;
      case 'offer':
        if (await this.send({ type: 'offerTrade', player: s.turn.player, give: nonZero(this.give), want: nonZero(this.want) })) this.resetPickers();
        break;
      case 'respond': {
        const [who, response] = arg.split(':') as [string, 'accept' | 'decline'];
        await this.send({ type: 'respondTrade', player: Number(who), response });
        break;
      }
      case 'endCounter': this.counterFor = null; this.resetPickers(); break;
      case 'counter': this.resetPickers(); this.counterFor = Number(arg); break;
      case 'sendCounter': {
        // The pickers are the responder's side; terms are stored from the turn player's side.
        const response = { give: nonZero(this.want), want: nonZero(this.give) };
        if (await this.send({ type: 'respondTrade', player: this.counterFor!, response })) { this.counterFor = null; this.resetPickers(); }
        break;
      }
      case 'confirm':
        if (await this.send({ type: 'confirmTrade', player, partner: Number(arg) })) this.dialog = null;
        break;
      case 'cancelTrade': await this.send({ type: 'cancelTrade', player }); break;
    }
    this.render();
  }

  private resetPickers() {
    this.give = zero();
    this.want = zero();
    this.bankGive = null;
  }

  /* ---------- drawing ---------- */

  private covered(s: GameState): boolean {
    const phase = s.turn.phase;
    return this.hideHands && s.winner === null && phase !== 'setupSettlement' && phase !== 'setupTrail'
      && this.seenSeat !== this.session.seat();
  }

  render() {
    if (this.retired) return;
    const s = this.session.view();
    const seat = this.session.seat();
    const covered = this.covered(s);
    if (s.turn.phase !== 'main') this.mode = null;
    if (this.chat && this.dialog === 'log') this.chat.unread = 0;
    this.ownTurn = ownTurn(this.session, s);
    showTurnSign(this.ownTurn ? seat : null);
    const stays = this.dialog === 'log' || this.dialog === 'menu' || this.dialog === 'settings' || this.dialog === 'leave';
    if (s.turn.player !== seat && s.turn.phase !== 'discard' && !stays) this.dialog = null;
    this.renderPlayers(s);
    this.renderPanel(s, seat, covered);
    this.renderModal(s, seat, covered);
    this.renderer.update(s, this.highlights(s), this.ghost);
  }

  private renderPlayers(s: GameState) {
    $('players').innerHTML = s.players.map((_, i) => `
      <div class="chip ${i === s.turn.player ? 'active' : ''}" data-player="${i}" style="--c:${PLAYER_COLORS[i]}">
        <div class="chip-name">${esc(this.session.names[i]!)}</div>
        <div class="chip-stats">
          <b>${t('points', { n: pointsShown(this.session, s, i, this.hideHands, this.covered(s)) })}</b>
          <span title="${t('hand', { n: handCount(s, i) })}">✋${handCount(s, i)}</span>
          <span>🂠${cardCount(s, i)}</span>
          ${s.players[i]!.guardsPlayed ? `<span>⚔${s.players[i]!.guardsPlayed}</span>` : ''}
          ${s.awards.longestTrail === i ? `<span title="${t('award.longestTrail')}">🛤</span>` : ''}
          ${s.awards.strongestGuard === i ? `<span title="${t('award.strongestGuard')}">🛡</span>` : ''}
        </div>
      </div>`).join('');
  }

  private renderPanel(s: GameState, seat: number, covered: boolean) {
    const me = s.players[seat]!;
    const actor = s.turn.phase === 'discard' ? Number(Object.keys(s.discards)[0]) : s.turn.player;
    const name = esc(this.session.names[s.turn.phase === 'discard' && s.discards[seat] ? seat : actor]!);
    const waiting = s.winner === null && (s.turn.phase === 'discard' ? !s.discards[seat] : s.turn.player !== seat);
    const prompt = waiting ? t('prompt.waiting', { name })
      : this.ghost ? t('prompt.confirm')
      : this.mode ? t('prompt.pick')
      : this.ownTurn && (s.turn.phase === 'preRoll' || s.turn.phase === 'main') ? t(`prompt.${s.turn.phase}.yours`)
      : t(`prompt.${s.turn.phase}`, { name: this.ownTurn ? t('turn.yours') : s.winner === null ? name : esc(this.session.names[s.winner]!), n: s.turn.phase === 'discard' ? s.discards[seat] ?? 0 : s.freeTrails });
    const dice = s.turn.dice ? `<span class="dice">${s.turn.dice.map((v) => '⚀⚁⚂⚃⚄⚅'[v - 1]).join('')}</span>` : '';
    $('prompt').innerHTML = `<span>${prompt}</span>${dice}`;

    this.hand = { seat, resources: me.resources };
    $('hand').innerHTML = RESOURCES.map((r) => `
      <div class="res" style="--c:${RESOURCE_COLORS[r]}">
        <span class="res-icon">${resourceIcon(r)}</span>
        <b>${covered ? '?' : me.resources[r]}</b>
        <small>${t(`res.${r}`)}</small>
        ${covered || this.suspended ? '' : this.received(seat, r)}
      </div>`).join('');

    this.renderNews(seat, covered);

    const legal = covered ? [] : this.session.legal();
    const can = (type: Action['type']) => legal.some((a) => a.type === type);
    const button = (act: string, label: string, enabled: boolean, arg = '', extra = '') =>
      `<button data-act="${act}" data-arg="${arg}" ${enabled ? '' : 'disabled'} class="${extra}">${label}</button>`;
    const main = s.turn.phase === 'main' && !covered && s.turn.player === seat;
    const held = me.cards.length + me.newCards.length;
    $('actions').innerHTML = [
      s.turn.phase === 'preRoll'
        ? button('roll', `🎲 ${t('action.roll')}`, can('rollDice'), '', 'primary')
        : button('end', t('action.end'), can('endTurn'), '', 'primary'),
      button('mode', t('action.trail'), main && can('placeTrail'), 'trail', this.mode === 'trail' ? 'on' : ''),
      button('mode', t('action.settlement'), main && can('placeSettlement'), 'settlement', this.mode === 'settlement' ? 'on' : ''),
      button('mode', t('action.city'), main && can('upgradeToCity'), 'city', this.mode === 'city' ? 'on' : ''),
      button('buy', t('action.buy'), can('buyCard')),
      button('open', t('action.cards', { n: covered ? '?' : held }), !covered && held > 0, 'cards'),
      button('open', t('action.trade'), main, 'trade'),
      button('open', this.chat?.unread ? t('chat.unread', { n: this.chat.unread }) : t('action.log'), true, 'log', 'small'),
      button('open', t('action.quit'), true, 'menu', 'small'),
      this.gameInfo(s),
    ].join('');
  }

  /** What this seat won and lost since its last turn. The row keeps its height when empty, so the board never jumps. */
  private renderNews(seat: number, covered: boolean) {
    const amounts = (sign: string, kind: string, r: Amounts) => ITEMS.filter((k) => r[k]).map((k) =>
      `<b class="${kind}">${sign}${Number(r[k])}${k === 'unknown' ? '🂠' : resourceIcon(k)}</b>`).join('');
    const lines = covered ? [] : this.news.of(seat).map(({ cause, other, got, lost }) => {
      const who = other === null ? '' : esc(this.session.names[other] ?? '');
      return `<span class="new" ${other === null ? '' : `style="--c:${PLAYER_COLORS[other]}"`}>${t(`news.${cause}`)}${who && ` <i>${who}</i>`} ${amounts('−', 'out', lost)}${amounts('+', 'in', got)}</span>`;
    });
    $('news').title = t('news.title');
    $('news').innerHTML = lines.join('') || `<span class="none">${t('news.none')}</span>`;
  }

  /** The "+2" on a resource that just came in. The style sheet takes it away, so nothing has to be drawn again for that. */
  private received(seat: number, r: Resource): string {
    const got = this.receipts.show(seat, r, performance.now());
    return got ? `<i class="got" style="animation-duration:${SHOWN_FOR}ms;animation-delay:-${Math.round(got.age)}ms">${t('res.got', { n: got.amount })}</i>` : '';
  }

  /** The corner of the action dock: the join code (online only) and the round. */
  private gameInfo(s: GameState): string {
    // A round is one turn for every player; turns are counted from the end of setup.
    const round = progress(s);
    const code = this.session.code ? `<span>${t('info.game')} <b>${esc(this.session.code)}</b></span>` : '';
    return `<div class="info">${code}<span>${round}</span></div>`;
  }

  /** True while an unfinished game is on. */
  unfinished() { return this.session.view().winner === null; }

  /** The main menu is showing over a game that keeps running. */
  suspend(suspended: boolean) {
    this.suspended = suspended;
    if (suspended) $('modal').hidden = true;
    else {
      this.render();
      this.callTurn();
    }
  }

  private renderLog() {
    // Patched, so a message being typed here keeps its cursor.
    patch($('log'), this.chatHtml() + this.log.slice(-40).reverse().map((l) => `<div>${esc(l)}</div>`).join(''));
  }

  private stepper(which: 'give' | 'want', label: string, max: (r: Resource) => number, cap = Infinity) {
    const chosen = total(this[which]);
    return `<div class="picker"><h3>${label}</h3><div class="picker-row">${RESOURCES.map((r) => `
      <div class="pick" style="--c:${RESOURCE_COLORS[r]}">
        <span title="${t(`res.${r}`)}">${resourceIcon(r)}</span>
        <button data-act="step" data-arg="${which}:${r}:1" ${this[which][r] >= max(r) || chosen >= cap ? 'disabled' : ''}>+</button>
        <b>${this[which][r]}</b>
        <button data-act="step" data-arg="${which}:${r}:-1" ${this[which][r] ? '' : 'disabled'}>−</button>
      </div>`).join('')}</div></div>`;
  }

  private renderModal(s: GameState, seat: number, covered: boolean) {
    const names = this.session.names.map(esc);
    const me = s.players[seat]!;
    const close = `<button data-act="close">${t('action.close')}</button>`;
    let body = '';
    let sheet = true;

    if (s.winner !== null) {
      body = `<h2>${t('win.title', { name: names[s.winner]!, n: totalPoints(s, s.winner) })}</h2>
        <button class="primary" data-act="quit">${t('action.ok')}</button>`;
    } else if (this.dialog === 'menu') {
      body = `<h2>${t('menu.title')}</h2>
        <button class="primary" data-act="close">${t('menu.keep')}</button>
        <button data-act="open" data-arg="settings">${t('settings.title')}</button>
        <button data-act="mainMenu">${t('menu.main')}</button>
        ${this.role === 'local' ? `<p class="note">${t('menu.saved')}</p>` : `<button class="danger" data-act="askLeave">${t('menu.leave')}</button>`}`;
    } else if (this.dialog === 'settings') {
      const choice = (act: string, arg: string, label: string, on: boolean) =>
        `<button data-act="${act}" data-arg="${arg}" class="${on ? 'on' : ''}" aria-pressed="${on}">${label}</button>`;
      body = `<h2>${t('settings.title')}</h2>
        ${displayLocked() ? '' : `<h3>${t('settings.display')}</h3><div class="row">${(['flat', 'stereo'] as const).map((d) =>
          choice('display', d, t(`settings.${d}`), display() === d)).join('')}</div>`}
        <h3>${t('settings.graphics')}</h3><div class="row">${(['simple', 'illustrated'] as const).map((v) =>
          choice('look', v, t(`settings.${v}`), visuals() === v)).join('')}</div>
        <h3>${t('settings.animations')}</h3><div class="row">${[true, false].map((on) =>
          choice('motion', on ? 'on' : 'off', t(on ? 'settings.on' : 'settings.off'), animations() === on)).join('')}</div>
        <h3>${t('settings.appearance')}</h3><div class="row">${(['auto', 'light', 'dark'] as const).map((a) =>
          choice('appearance', a, t(`settings.${a}`), appearance() === a)).join('')}</div>
        <h3>${t('settings.pointer')}</h3><div class="row">${(['dot', 'mouse'] as const).map((c) =>
          choice('pointer', c, t(`settings.${c}`), cursor() === c)).join('')}</div>
        <button data-act="open" data-arg="menu">${t('settings.back')}</button>`;
    } else if (this.dialog === 'leave' && this.role !== 'local') {
      body = `<h2>${t('menu.leave')}?</h2><p class="note">${t(`menu.leave.${this.role}`)}</p>
        <button class="primary" data-act="close">${t('menu.keep')}</button>
        <button class="danger" data-act="quit">${t('menu.leaveSure')}</button>`;
    } else if (covered) {
      body = `<h2>${t('pass.title', { name: names[seat]! })}</h2>
        <button class="primary" data-act="ready" style="background:${PLAYER_COLORS[seat]}">${t('pass.ready', { name: names[seat]! })}</button>`;
    } else if (s.turn.phase === 'discard' && s.discards[seat]) {
      const n = s.discards[seat] ?? 0;
      body = `<h2>${t('discard.title', { name: names[seat]!, n })}</h2>
        ${this.stepper('give', '', (r) => me.resources[r], n)}
        <button class="primary" data-act="discard" ${total(this.give) === n ? '' : 'disabled'}>${t('discard.confirm', { n })}</button>`;
    } else if (s.turn.phase === 'steal' && s.turn.player === seat) {
      body = `<h2>${t('steal.title')}</h2>${s.victims.map((v) =>
        `<button data-act="steal" data-arg="${v}" style="border-color:${PLAYER_COLORS[v]}">${names[v]} (✋${handCount(s, v)})</button>`).join('')}`;
    } else if (this.dialog === 'cards') {
      const rows = [...me.cards.map((c) => [c, false] as const), ...me.newCards.map((c) => [c, true] as const)];
      body = `<div class="cards">${rows.map(([c, fresh]) => `
        <div class="card"><b>${t(`card.${c}`)}</b><p>${t(`card.${c}.text`)}</p>
        ${c === 'landmark' ? '' : fresh ? `<small>${t('new.card')}</small>` : `<button data-act="play" data-arg="${c}" ${canPlay(s, seat, c) ? '' : 'disabled'}>${t('action.play')}</button>`}</div>`).join('')}</div>${close}`;
    } else if (this.dialog === 'corner') {
      body = `<h2>${t('corner.title')}</h2><div class="row">${RESOURCES.map((r) =>
        `<button data-act="corner" data-arg="${r}">${resourceIcon(r)} ${t(`res.${r}`)}</button>`).join('')}</div>${close}`;
    } else if (this.dialog === 'windfall') {
      const n = Math.min(2, total(s.bank));
      body = `<h2>${t('windfall.title')}</h2>${this.stepper('want', '', (r) => s.bank[r], n)}
        <div class="row">${close}<button class="primary" data-act="windfall" ${total(this.want) === n ? '' : 'disabled'}>${t('action.ok')}</button></div>`;
    } else if (this.dialog === 'log') {
      body = `${this.chatHtml()}<div class="log-full">${this.log.slice().reverse().map((l) => `<div>${esc(l)}</div>`).join('')}</div>${close}`;
    } else if (s.trade && s.turn.player !== seat && (!s.trade.responses[seat] || this.counterFor !== null)) {
      body = this.tradeBody(s, seat, names); // an offer is waiting for this seat's answer
    } else if (this.dialog === 'trade' && s.turn.phase === 'main') {
      body = this.tradeBody(s, seat, names);
    } else sheet = false;

    const modal = $('modal');
    modal.hidden = !sheet || this.suspended;
    modal.className = covered ? 'cover' : '';
    const html = sheet ? `<div class="sheet">${body}</div>` : '';
    // A message being typed keeps its cursor while the others play on.
    if (this.dialog === 'log' && modal.querySelector('.chat')) patch(modal, html);
    else modal.innerHTML = html;
  }

  private tradeBody(s: GameState, seat: number, names: string[]): string {
    const me = s.players[seat]!;
    const tabs = `<div class="row tabs">${(['bank', 'players'] as const).map((k) =>
      `<button data-act="tab" data-arg="${k}" class="${this.tab === k ? 'on' : ''}">${t(`trade.${k}`)}</button>`).join('')}
      <button data-act="close">${t('action.close')}</button></div>`;
    const amounts = (r: Partial<Resources>) => RESOURCES.filter((k) => r[k]).map((k) => `${r[k]}${resourceIcon(k)}`).join(' ');

    const mine = s.turn.player === seat;
    if (mine && this.tab === 'bank') {
      const legal = this.session.legal().filter((a) => a.type === 'bankTrade');
      return `${tabs}<h3>${t('trade.give')}</h3><div class="row">${RESOURCES.map((r) => {
        const ratio = tradeRatio(s, seat, r);
        return `<button data-act="bankGive" data-arg="${r}" class="${this.bankGive === r ? 'on' : ''}" ${me.resources[r] >= ratio ? '' : 'disabled'}>${ratio}${resourceIcon(r)}</button>`;
      }).join('')}</div><h3>${t('trade.get')}</h3><div class="row">${RESOURCES.map((r) =>
        `<button data-act="bankGet" data-arg="${r}" ${legal.some((a) => a.type === 'bankTrade' && a.give === this.bankGive && a.receive === r) ? '' : 'disabled'}>1${resourceIcon(r)}</button>`).join('')}</div>`;
    }

    if (this.counterFor !== null) {
      return `<h2 style="color:${PLAYER_COLORS[this.counterFor]}">${names[this.counterFor]}</h2>
        ${this.stepper('give', t('trade.give'), () => 19)}${this.stepper('want', t('trade.get'), () => 19)}
        <div class="row"><button data-act="endCounter">${t('action.cancel')}</button><button class="primary" data-act="sendCounter">${t('trade.send')}</button></div>`;
    }

    const offer = s.trade;
    if (!offer) {
      return `${tabs}${this.stepper('give', t('trade.give'), (r) => me.resources[r])}${this.stepper('want', t('trade.get'), () => 19)}
        <button class="primary" data-act="offer" ${total(this.give) && total(this.want) ? '' : 'disabled'}>${t('trade.offer')}</button>`;
    }
    const rows = s.players.map((_, i) => {
      if (i === s.turn.player || (s.turn.player !== seat && i !== seat)) return '';
      const answer = offer.responses[i];
      const status = !answer ? t('trade.waiting') : answer === 'accept' ? t('trade.accepted') : answer === 'decline' ? t('trade.declined')
        : t('trade.countered', { give: amounts(answer.give), get: amounts(answer.want) });
      // Someone else's hand is hidden here (one shared screen), so only this seat's own Accept can be greyed out.
      const short = i === seat && !this.session.legal().some((a) => a.type === 'respondTrade' && a.response === 'accept');
      const reply = this.session.controls(i) ? `
        <button data-act="respond" data-arg="${i}:accept" ${short ? 'disabled' : ''}>${t('trade.accept')}</button>
        <button data-act="respond" data-arg="${i}:decline">${t('trade.decline')}</button>
        <button data-act="counter" data-arg="${i}">${t('trade.counter')}</button>` : '';
      const able = this.session.legal().some((a) => a.type === 'confirmTrade' && a.partner === i);
      const confirm = answer && answer !== 'decline' ? `<button class="primary" data-act="confirm" data-arg="${i}" ${able ? '' : 'disabled'}>${t('trade.confirm')}</button>` : '';
      return `<div class="answer" style="--c:${PLAYER_COLORS[i]}"><div><b>${names[i]}</b> ${status}</div><div class="row">${reply}${confirm}</div></div>`;
    }).join('');
    if (!mine) {
      // Seen from the responder's side: the turn player's "want" is what they would give.
      return `<h2>${names[s.turn.player]}</h2><p>${t('trade.give')} ${amounts(offer.want)} · ${t('trade.get')} ${amounts(offer.give)}</p>${rows}`;
    }
    return `${tabs}<p>${t('trade.give')} ${amounts(offer.give)} · ${t('trade.get')} ${amounts(offer.want)}</p>${rows}
      <button data-act="cancelTrade">${t('trade.withdraw')}</button>`;
  }
}

const nonZero = (c: Counts): Partial<Resources> => Object.fromEntries(Object.entries(c).filter(([, n]) => n > 0));
