/**
 * Two phones on one seat, each showing one eye at full size. The first phone runs the game as
 * usual and shows only its own copy of the pair; the second joins with a code, draws the other
 * copy from what the first sends, and hands its presses back. What goes between them is in
 * duo-protocol.ts, the connection in duo-link.ts.
 */
import { key } from '../edition.ts';
import { legalActions, type GameEvent } from '../../../engine/src/index.ts';
import { copyText } from '../clipboard.ts';
import { lockDisplay } from '../display.ts';
import { t } from '../i18n/index.ts';
import { phoneLink } from '../links.ts';
import type { LocalSession } from '../session/local.ts';
import type { Session } from '../session/session.ts';
import type { GameUI, PairedBoard } from '../ui.ts';
import {
  moment, pinching, readFrame, readSettings, readTap, unplayed,
  type HostLink, type Link, type MirrorLink, type Screen, type Settings, type Touch,
} from './duo-protocol.ts';
import type { StereoGame } from './game.ts';
import { qrSvg } from './qr.ts';

export interface DuoHost {
  menu: HTMLElement;
  game: HTMLElement;
  /** The stereo board, made on first use. */
  board(): StereoGame;
  /** The game this phone is running, if it is on screen. */
  ui(): GameUI | null;
  /** A game screen for the second phone, on the given session. */
  mirrorUi(session: Session, hide: boolean, color: number): GameUI;
  /** Back to this phone's own menu. */
  home(): void;
}

/** Height of one copy as a share of its width, when it has the whole screen. */
const TALL = 1.75;
/** How much of the width a copy takes: all of it cross-eyed, less to look through the screen. */
const SCALE = { cross: 1, through: 0.8, min: 0.4, step: 0.05 };
const TICKET = key('stereo.duo');
const SCALE_KEY = key('stereo.duo.scale');
const PATIENCE = 6000;
/** A finger on the second phone: how often its moves are told, how often it says that it is still there, and when it is taken for lost. */
const FINGER = { step: 50, still: 500, lost: 2000 };
interface Ticket { role: 'host' | 'mirror'; code: string; side: 0 | 1 }
/** The link this tab had before a reload, if any. */
export function kept(): Ticket | null {
  try { return JSON.parse(sessionStorage.getItem(TICKET) ?? 'null') as Ticket | null; } catch { return null; }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The second phone's view of the game: whatever the first one sent last. */
class MirrorSession implements Session {
  screen: Screen;
  private listeners: ((events: GameEvent[]) => void)[] = [];
  constructor(screen: Screen) { this.screen = screen; }
  get names() { return this.screen.names; }
  seat() { return this.screen.seat; }
  controls(player: number) { return !this.screen.solo || player === 0; }
  view() { return this.screen.view; }
  legal() { return legalActions(this.screen.view, this.screen.seat); }
  async send() { return null; } // presses go back as presses, never as moves
  subscribe(listener: (events: GameEvent[]) => void) { this.listeners.push(listener); }
  emit(events: GameEvent[]) { for (const listener of this.listeners) listener(events); }
}

export function createDuo(host: DuoHost) {
  let hosting: HostLink | null = null;
  let mirroring: MirrorLink | null = null;
  /** Hosting: the second phone is there. */
  let joined = false;
  /** This phone's side: 0 left, 1 right. Null while there is only one phone. */
  let side: 0 | 1 | null = null;
  /** Hosting: the side to keep for this phone once the other arrives. */
  let hostSide: 0 | 1 = 0;
  let made = false;

  // Hosting.
  let session: LocalSession | null = null;
  let game = 0;
  let effects: Screen['effects'] = [];
  let number = Date.now();
  let got = 0;
  let queued = false;
  let sent = '';
  /** When this phone last zoomed or dragged. */
  let movedAt = 0;
  /** The finger on the second phone, and whether it has been part of a pinch since it came down. */
  let far: Touch | null = null;
  let pinched = false;
  let farLost: ReturnType<typeof setTimeout> | undefined;
  /** See Settings.pinch. */
  let pinch = 0;

  // Mirroring.
  let mirrored: MirrorSession | null = null;
  let mirrorUi: GameUI | null = null;
  let played = 0;
  let settings: Settings | null = null;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  /** The finger here, and what the first phone last heard of it. */
  let near: Touch | null = null;
  let told: { near: Touch | null; at: number } = { near: null, at: 0 };
  let telling: ReturnType<typeof setInterval> | undefined;

  /* ---------- the pieces on screen ---------- */

  const sheet = document.createElement('div');
  sheet.id = 'duo';
  sheet.hidden = true;
  const note = document.createElement('div');
  note.id = 'duoNote';
  note.hidden = true;
  document.body.append(sheet, note);

  function say(text: string, life = 3000) {
    note.textContent = text;
    note.hidden = false;
    setTimeout(() => { if (note.textContent === text) note.hidden = true; }, life);
  }
  function show(body: string) {
    sheet.innerHTML = `<div class="sheet">${body}</div>`;
    sheet.hidden = false;
  }
  const hide = () => { sheet.hidden = true; };
  const on = (selector: string, act: () => void) => {
    for (const el of sheet.querySelectorAll<HTMLElement>(selector)) el.onclick = act;
  };

  const crossed = () => host.menu.classList.contains('cross');
  function scale(): number {
    const mode = crossed() ? 'cross' : 'through';
    let kept = 0;
    try { kept = Number(localStorage.getItem(`${SCALE_KEY}.${mode}`)); } catch { /* private browsing */ }
    return kept || SCALE[mode];
  }
  function resize(by: number) {
    const next = Math.min(1, Math.max(SCALE.min, scale() + by));
    try { localStorage.setItem(`${SCALE_KEY}.${crossed() ? 'cross' : 'through'}`, String(next)); } catch { /* private browsing */ }
    size();
  }
  const sizing = (view: HTMLElement) =>
    Math.max(160, Math.min(view.clientWidth - 4, (view.clientHeight - 4) / TALL)) * scale();
  function size() {
    host.menu.style.setProperty('--duo', String(scale()));
    if (!made) return;
    host.board().side = side ?? 0;
    host.board().setWidth(side === null ? null : sizing);
  }

  /** Show one copy, the one for this side, or both again (null). */
  function layout(next: 0 | 1 | null) {
    side = next;
    lockDisplay(side !== null);
    for (const el of [host.menu, host.game]) {
      el.classList.toggle('duo', side !== null);
      el.classList.toggle('duo-0', side === 0);
      el.classList.toggle('duo-1', side === 1);
    }
    size();
    bars();
  }

  /** The controls for two phones, in the bar under the menu and under the game. */
  function bars() {
    for (const bar of [host.menu, host.game].map((el) => el.querySelector('.stereo-bar'))) {
      if (!bar) continue;
      let own = bar.querySelector<HTMLElement>('.duo-bar');
      if (!own) {
        own = document.createElement('span');
        own.className = 'duo-bar';
        bar.append(own);
        own.addEventListener('click', (e) => pressBar((e.target as HTMLElement).closest<HTMLElement>('[data-duo]')?.dataset.duo));
      }
      own.innerHTML = side === null
        ? `<button data-duo="open">${t('duo.open')}</button>`
        : `<button data-duo="swap">${t(side ? 'duo.right' : 'duo.left')}</button>
           <button data-duo="smaller">− ${t('stereo.smaller')}</button>
           <button data-duo="bigger">+ ${t('stereo.bigger')}</button>
           <button data-duo="unlink">${t('duo.unlink')}</button>`;
    }
  }

  function pressBar(what: string | undefined) {
    if (what === 'open') offer();
    if (what === 'smaller') resize(-SCALE.step);
    if (what === 'bigger') resize(SCALE.step);
    if (what === 'unlink') end();
    if (what === 'swap') {
      if (mirroring) mirroring.tap(JSON.stringify({ do: 'swap' }));
      else swap();
    }
  }

  /* ---------- keeping the screens awake, and remembering the link ---------- */

  let lock: { release(): Promise<void> } | null = null;
  async function awake(keep: boolean) {
    const wake = (navigator as unknown as { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
    void lock?.release().catch(() => {});
    lock = keep && wake ? await wake.request('screen').catch(() => null) : null;
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && side !== null) void awake(true);
  });

  function keep(ticket: Ticket | null) {
    try {
      if (ticket) sessionStorage.setItem(TICKET, JSON.stringify(ticket));
      else sessionStorage.removeItem(TICKET);
    } catch { /* a reload will lose the link */ }
  }

  /** The connection is its own file, loaded only when phones are linked. */
  async function load(): Promise<Link> {
    const file = './link.js';
    try { return ((await import(file)) as { link: Link }).link; } catch { throw new Error('offline'); }
  }
  const reason = (e: unknown) => {
    const code = (e as Error)?.message ?? '';
    const text = t(`duo.error.${code}`);
    return text.startsWith('duo.') ? t('duo.error.offline') : text;
  };

  /* ---------- linking ---------- */

  function offer(code = '', error = '') {
    show(`<h2>${t('duo.title')}</h2>
      <p class="note">${t('duo.how')}</p>
      ${code ? '' : `<button class="primary" data-start>${t('duo.start')}</button>`}
      <input id="duoCode" maxlength="6" placeholder="${t('duo.code')}" autocapitalize="characters" autocomplete="off" value="${esc(code)}">
      <button ${code ? 'class="primary"' : ''} data-join>${t('duo.join')}</button>
      <small class="note">${esc(error)}</small>
      <button data-cancel>${t('action.cancel')}</button>`);
    on('[data-start]', () => void start());
    on('[data-join]', () => void join(sheet.querySelector<HTMLInputElement>('#duoCode')!.value.trim().toUpperCase()));
    on('[data-cancel]', hide);
  }

  async function start(earlier?: Ticket) {
    hosting?.close();
    hosting = null;
    joined = false;
    sent = '';
    hostSide = earlier?.side ?? 0;
    if (!earlier) show(`<p class="note">${t('duo.connecting')}</p>`);
    try {
      const link = await (await load()).host({
        joined() {
          joined = true;
          hide();
          layout(hostSide);
          void awake(true);
          say(t('duo.linked'));
          sendSettings();
          changed();
        },
        left() {
          if (!joined) return;
          end();
          say(t('duo.gone'));
        },
        tap: received,
      }, earlier?.code);
      hosting = link;
      keep({ role: 'host', code: link.code, side: hostSide });
      sendSettings();
      changed();
      if (!joined) showCode(link.code);
    } catch (e) {
      keep(null);
      offer('', reason(e));
    }
  }

  function showCode(code: string) {
    const address = phoneLink(location.href, code);
    show(`<h2>${t('duo.title')}</h2>
      <p class="note">${t('duo.share')}</p>
      ${qrSvg(address, t('duo.qr'))}
      <h1 class="code">${code}</h1>
      <p class="note"><a class="link" href="${esc(address)}" target="_blank" rel="noopener">${esc(address)}</a></p>
      <button class="primary" data-copy>${t('online.copy')}</button>
      <p class="note">${t('duo.waiting')}</p>
      <button data-cancel>${t('action.cancel')}</button>`);
    on('[data-copy]', () => void copyText(address).then((done) => say(t(done ? 'online.copied' : 'online.copyFailed'))));
    on('[data-cancel]', () => { end(); hide(); });
  }

  async function join(code: string) {
    show(`<p class="note">${t('duo.connecting')}</p>`);
    try {
      const link = await (await load()).mirror(code, {
        screen: draw,
        settings: apply,
        ended() {
          if (!mirroring) return;
          end();
          say(t('duo.gone'));
        },
      });
      hosting?.close();
      hosting = null;
      // A game of this phone's own would draw over the other one, so put it away (it stays saved).
      host.home();
      mirroring = link;
      keep({ role: 'mirror', code, side: 1 });
      host.menu.hidden = true;
      host.game.hidden = true;
      layout(settings?.side ?? 1);
      void awake(true);
      if (!mirrored) wait();
    } catch (e) {
      keep(null);
      offer(code, reason(e));
    }
  }

  /** Unlink, from either phone. */
  function end() {
    const was = mirroring;
    hosting?.close();
    mirroring?.close();
    hosting = mirroring = null;
    joined = false;
    sent = '';
    mirrored = null;
    mirrorUi = null;
    settings = null;
    clearTimeout(waiting);
    clearInterval(telling);
    near = null;
    if (made) host.board().led = false;
    reach(null);
    keep(null);
    void awake(false);
    hide();
    layout(null);
    if (was) host.home();
  }

  /* ---------- the first phone ---------- */

  function screen(): Screen | null {
    const ui = host.ui();
    if (!ui || !session || host.game.hidden) return null;
    return {
      game, names: session.names, seat: session.seat(), solo: !session.controls(1), hide: session.hide,
      color: session.color, view: session.view(), ui: ui.share(), effects,
    };
  }

  /** Send the screen, once whatever is changing it has finished. */
  function changed() {
    if (!hosting || queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      hosting?.screen(JSON.stringify({ got, screen: screen() }));
      sendSettings(); // a game coming on may have changed the zoom
    });
  }

  function sendSettings() {
    if (!hosting) return;
    const chosen = (what: string) => host.game.querySelector<HTMLElement>(`[data-${what}].on`)?.getAttribute(`data-${what}`) ?? 'current';
    const next: Settings = {
      side: hostSide ? 0 : 1, cross: crossed(), buttons: chosen('buttons'), spots: chosen('spots'),
      look: made ? host.board().getLook() : { zoom: 1, x: 0, y: 0 }, pinch,
    };
    const text = JSON.stringify(next);
    if (text !== sent) hosting.settings((sent = text));
  }

  /** The second phone's finger is here now. With one on this phone it pinches, and this phone does the zooming for both. */
  function reach(at: Touch | null, seen = pinch) {
    clearTimeout(farLost);
    // Its lift may never arrive, and then every drag here would be taken for a pinch.
    if (at) farLost = setTimeout(() => reach(null), FINGER.lost);
    if (at && !far) pinched = false;
    far = at;
    if (made) host.board().setFar(at, seen !== pinch);
    paired();
  }
  /** Tell the second phone when a pinch across the two starts and ends. */
  function paired() {
    const now = made && host.board().paired();
    if (now) pinched = true;
    if (now === pinching(pinch)) return;
    pinch++;
    sendSettings();
  }

  function swap() {
    reach(null);
    hostSide = hostSide ? 0 : 1;
    if (hosting) keep({ role: 'host', code: hosting.code, side: hostSide });
    layout(hostSide);
    sendSettings();
  }

  /** The control to press for a switch between looking through and crossing the eyes. */
  const crossButton = () => (made && !host.game.hidden ? host.game.querySelector<HTMLElement>('[data-cross]') : host.menu.querySelector<HTMLElement>('#cross'));

  /** A press from the second phone. */
  function received(text: string) {
    const tap = readTap(text);
    if (!tap) return;
    const now = screen();
    const ui = host.ui();
    if (tap.do === 'look') {
      // Zooming moves no piece, so only the settings go back.
      if (now && tap.pinch === pinch && !pinching(pinch)) host.board().setLook(tap.look);
      return sendSettings();
    }
    if (tap.do === 'finger') return reach(now ? tap.at : null, tap.pinch);
    got++;
    if (tap.do === 'swap') swap();
    else if (tap.do === 'cross') { if (tap.cross !== crossed()) crossButton()?.click(); }
    else if (now && ui && tap.on === moment(now)) {
      if (tap.do === 'spot') {
        // Lifted before it heard that it was pinching.
        if (!pinched) ui.tapSpot(tap.spot);
      } else {
        // Only what this screen offers right now can be pressed.
        const button = [...host.game.querySelectorAll<HTMLButtonElement>('.eye[data-side="0"] [data-act]')].find((el) =>
          el.dataset.act === tap.act && (el.dataset.arg ?? '') === tap.arg && !el.disabled && !el.closest('[hidden]'));
        if (button) void ui.click(button);
      }
    }
    changed();
  }

  /* ---------- the second phone ---------- */

  function wait() {
    show(`<h2>${t('duo.title')}</h2>
      <p>${t('duo.ready')}</p>
      <button data-cancel>${t('duo.unlink')}</button>`);
    on('[data-cancel]', end);
  }

  function draw(text: string) {
    const frame = readFrame(text);
    if (!frame) return;
    clearTimeout(waiting);
    note.hidden = true;
    const next = frame.screen;
    if (!next) {
      mirrored = null;
      mirrorUi = null;
      host.game.hidden = true;
      return wait();
    }
    if (mirrored?.screen.game !== next.game) {
      // A new game on the first phone: a new screen here, without replaying what already happened.
      hide();
      mirrored = new MirrorSession(next);
      host.menu.hidden = true;
      host.game.hidden = false;
      const board = host.board();
      board.show();
      mirrorUi = host.mirrorUi(mirrored, next.hide, next.color);
      played = Math.max(0, ...next.effects.map((e) => e.n));
      bars();
      size();
      if (settings) apply(JSON.stringify(settings));
    } else {
      mirrored.screen = next;
      for (const { n, events } of unplayed(next, played)) {
        host.board().reseed(n);
        mirrored.emit(events);
        played = n;
      }
    }
    mirrorUi?.adopt(next.ui);
  }

  function apply(text: string) {
    const next = readSettings(text);
    if (!next) return;
    // The first phone zooms for both while a finger is on each, and says where that ended.
    const led = pinching(next.pinch) || (!!settings && settings.pinch !== next.pinch);
    settings = next;
    if (next.side !== side) layout(next.side);
    if (next.cross !== crossed()) crossButton()?.click();
    if (!made) return;
    for (const what of ['buttons', 'spots'] as const) {
      const button = [...host.game.querySelectorAll<HTMLElement>(`[data-${what}]`)].find((el) => el.getAttribute(`data-${what}`) === next[what]);
      if (button && !button.classList.contains('on')) button.click();
    }
    host.board().led = !!mirroring && pinching(next.pinch);
    // While fingers here are moving the board, the first phone's answers lag behind them.
    if (led) movedAt = 0;
    if (mirrored && Date.now() - movedAt > 600) host.board().setLook(next.look);
  }

  function send(tap: object) {
    if (!mirroring || !mirrored) return;
    mirroring.tap(JSON.stringify({ ...tap, on: moment(mirrored.screen) }));
    clearTimeout(waiting);
    waiting = setTimeout(() => say(t('duo.silent'), 5000), PATIENCE);
  }

  /** Tell the other phone where the board is, a few times a second while it moves. */
  let pending: ReturnType<typeof setTimeout> | undefined;
  function moved() {
    movedAt = Date.now();
    pending ??= setTimeout(() => {
      pending = undefined;
      if (mirroring) mirroring.tap(JSON.stringify({ do: 'look', look: host.board().getLook(), pinch: settings?.pinch ?? 0 }));
      else sendSettings();
    }, pinching(pinch) ? FINGER.step : 100);
  }

  /** The one finger on this phone's board came, moved or went. */
  function touched(next: Touch | null) {
    if (!mirroring) return paired();
    const changed = !near !== !next;
    if (!next && near !== told.near) tell(); // where it was lifted
    near = next;
    if (!changed) return; // its moves are told in steps
    clearInterval(telling);
    tell();
    if (near) telling = setInterval(() => {
      if (near !== told.near || Date.now() - told.at >= FINGER.still) tell();
    }, FINGER.step);
  }
  function tell() {
    told = { near, at: Date.now() };
    mirroring?.tap(JSON.stringify({ do: 'finger', at: near, pinch: settings?.pinch ?? 0 }));
  }

  // Crossed or not is one choice for both phones, whichever phone it is made on.
  let wasCrossed = crossed();
  new MutationObserver(() => {
    if (crossed() === wasCrossed) return;
    wasCrossed = crossed();
    size();
    if (mirroring && settings && settings.cross !== wasCrossed) mirroring.tap(JSON.stringify({ do: 'cross', cross: wasCrossed }));
    else sendSettings();
  }).observe(host.menu, { attributes: true, attributeFilter: ['class'] });

  return {
    /** True on the second phone: presses go to the first one. */
    get mirroring() { return mirroring !== null; },
    /** The stereo board has just been made. */
    boardMade() {
      made = true;
      host.board().onLook = moved;
      host.board().onTouch = touched;
      bars();
      size();
      sendSettings();
    },
    /** The board to give the game screen, so that every redraw reaches the other phone. */
    tee(board: StereoGame): PairedBoard {
      return {
        update(state, highlights, ghost) {
          board.update(state, highlights, ghost);
          changed();
        },
        hit: (x, y) => board.hit(x, y),
        createStage: (names, state) => board.createStage(names, state),
      };
    },
    /** A game is about to start on this phone. Call before its screen subscribes to it. */
    watch(next: LocalSession) {
      // Back from the regular display with the same game: it is watched already.
      if (session === next) return;
      session = next;
      game = Math.max(game + 1, Date.now());
      effects = [];
      next.subscribe((events) => {
        number = Math.max(number + 1, Date.now());
        host.board().reseed(number);
        effects = [...effects.slice(-5), { n: number, events }];
        changed();
      });
    },
    /** This phone's screen changed: a game came on, or the menu did. */
    changed,
    press(el: HTMLElement) {
      send({ do: 'press', act: el.dataset.act ?? '', arg: el.dataset.arg ?? '' });
    },
    tap(x: number, y: number) {
      send({ do: 'spot', spot: host.board().hit(x, y) });
    },
    /** Call once stereo is on screen: picks up a link from before a reload, or the code from another phone's link. */
    open(code = '') {
      bars();
      if (hosting || mirroring) return;
      const ticket = kept();
      if (code && !(ticket?.role === 'host' && ticket.code === code)) offer(code);
      else if (ticket?.role === 'host') void start(ticket);
      else if (ticket) void join(ticket.code);
    },
    /** The regular display is taking over, which has no use for a second phone. */
    unlink() {
      if (hosting || mirroring) end();
      hide();
    },
  };
}
