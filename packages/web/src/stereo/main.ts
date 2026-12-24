/**
 * The stereogram edition, served at /stereo/. Games on this device, and online play: the same
 * online rooms as the regular page. The menu (menu.ts) and the game screen (game.ts) are both
 * side-by-side pairs, on one screen or (for games on this device) split over two phones on the
 * same seat (duo.ts).
 */
import { copyText } from '../clipboard.ts';
import type { OnlineBackend, OnlineRoom, RoomEvents } from '../online/backend.ts';
import { readSaved } from '../online/move.ts';
import { createMover } from '../online/mover.ts';
import { inviteLink } from '../online/invite.ts';
import { serverBackend } from '../online/server.ts';
import { LocalSession } from '../session/local.ts';
import { serverAvailable } from '../session/remote.ts';
import { pageSaves } from '../session/saves.ts';
import type { Session } from '../session/session.ts';
import { t } from '../i18n/index.ts';
import { setFirstColor, setSeatColors } from '../theme.ts';
import { showTurnSign } from '../turn-sign.ts';
import { GameUI } from '../ui.ts';
import { createDuo } from './duo.ts';
import { createStereoGame, type StereoGame } from './game.ts';
import { createMenu, type Choices } from './menu.ts';

const $ = (id: string) => document.getElementById(id)!;

let ui: GameUI | null = null;
let local: LocalSession | null = null;
let board: StereoGame | null = null;

/** The regular page's saved game is this one too. */
const saves = pageSaves({
  taken() { menu(t('menu.taken')); },
  changed() { if (!ui) stereoMenu.offer(saves.resumable()); },
});

const choices: Choices = {
  solo: true,
  players: 4,
  color: 0,
  level: 'easy',
  hide: true,
  names: [1, 2, 3, 4].map((n) => t('setup.name', { n })),
};

/** The stereo board, made the first time a game is shown. */
function theBoard(): StereoGame {
  if (board) return board;
  board = createStereoGame($('game'), $('menu'), (x, y) => (duo.mirroring ? duo.tap(x, y) : ui?.tap(x, y)));
  duo.boardMade();
  return board;
}

function play(session: LocalSession) {
  local = session;
  $('menu').hidden = true;
  $('game').hidden = false;
  theBoard().show();
  $('log').innerHTML = '';
  setFirstColor(session.color);
  duo.watch(session);
  ui = new GameUI(session, duo.tee(theBoard()), session.hide, 'local', { menu, leave: menu, move: mover });
  session.wake();
  duo.changed();
}

/* ---------- online play: a game server if one serves this page, otherwise Firebase ---------- */

let backend: OnlineBackend | null = null;
let room: OnlineRoom | null = null;

async function findBackend(): Promise<OnlineBackend | null> {
  if (await serverAvailable()) return serverBackend;
  if (!location.protocol.startsWith('http')) return null;
  // Firebase is a separate file, loaded only here, and sits one folder up from this page.
  const file = '../online.js';
  try { return ((await import(file)) as { backend: OnlineBackend }).backend; } catch { return null; }
}

function errorText(code: string) {
  const text = t(`error.${code}`);
  return text.startsWith('error.') ? t('error.generic') : text;
}

/** The online game is on: the same screen as a game on this device, but the room keeps it. */
function playOnline(session: Session) {
  $('menu').hidden = true;
  $('game').hidden = false;
  theBoard().show();
  $('log').innerHTML = '';
  setSeatColors(session.colors);
  const role = session.seat() === 0 ? 'host' : 'guest';
  // An online game keeps running behind the main menu, so "Main menu" pauses it instead of leaving.
  ui = new GameUI(session, duo.tee(theBoard()), false, role, { menu: pause, leave: menu, move: mover });
}

/** The other device opens the regular page, which also suits one phone. */
const mover = createMover({
  backend: () => backend,
  what() {
    const saved = local && saves.latest();
    return saved ? { saved: JSON.stringify(saved) } : room && { room };
  },
  link: (code) => inviteLink(code, location.href),
  errorText,
  refresh: () => ui?.refresh(),
  done(moved) {
    if ('saved' in moved) saves.drop();
    menu(t('move.done'));
  },
});

/** The main menu over a running online game: nothing is left or lost until "Leave game". */
function pause() {
  ui?.suspend(true);
  $('game').hidden = true;
  $('menu').hidden = false;
  stereoMenu.showRunning(ui?.role === 'host' ? 'host' : 'guest');
}

// Closing the tab gives up an online seat, so ask first.
window.addEventListener('beforeunload', (e) => {
  if (ui && ui.role !== 'local' && ui.unfinished()) e.preventDefault();
});

const roomEvents: RoomEvents = {
  lobby: (lobby) => {
    $('game').hidden = true;
    $('menu').hidden = false;
    stereoMenu.showLobby(lobby);
  },
  session: playOnline,
  gone: () => {
    room = null;
    menu();
    stereoMenu.say(t('online.closed'));
  },
};

const stereoMenu = createMenu($('menu'), choices, {
  start() {
    const { solo, players, color, level, hide } = choices;
    const names = Array.from({ length: players }, (_, i) =>
      solo && i ? t('setup.botName', { n: i }) : choices.names[i]?.trim() || t('setup.name', { n: i + 1 }));
    play(LocalSession.create(names, solo ? { hide: false, difficulty: level, color } : { hide }, saves.open()));
  },
  resume() {
    const saved = saves.game();
    if (saved) play(new LocalSession(saved, saves.open()));
    else stereoMenu.offer(null);
  },
  async enter(nickname, code) {
    if (!backend) return t('error.offline');
    try {
      if (code && backend.move && await backend.move.waits(code)) {
        const moved = await backend.move.take(code, roomEvents);
        if ('saved' in moved) play(new LocalSession(readSaved(moved.saved)!, saves.open()));
        else room = moved.room;
        return null;
      }
      const entered = await (code ? backend.join(code, nickname, roomEvents) : backend.create(nickname, roomEvents));
      room?.leave();
      room = entered;
      return null;
    } catch (e) {
      return errorText((e as Error).message);
    }
  },
  async startOnline() {
    try { await room?.start(); return null; } catch (e) { return errorText((e as Error).message); }
  },
  async change(profile) {
    try { await room?.change(profile); return null; } catch (e) { return errorText((e as Error).message); }
  },
  copyLink: (code) => copyText(inviteLink(code, location.href)),
  leaveOnline() {
    // Leaving a running game goes back to the main menu; leaving the room before the game does too.
    menu();
  },
  returnToGame() {
    $('menu').hidden = true;
    $('game').hidden = false;
    ui?.suspend(false);
  },
});

/** `note` says why the menu came up by itself. */
function menu(note = '') {
  ui = null;
  mover.close();
  showTurnSign(null);
  local?.stop();
  local = null;
  saves.release();
  room?.leave();
  room = null;
  $('modal').hidden = true;
  $('game').hidden = true;
  $('menu').hidden = false;
  stereoMenu.show(saves.resumable(), note);
  duo.changed();
}

const duo = createDuo({
  menu: $('menu'),
  game: $('game'),
  board: theBoard,
  ui: () => ui,
  mirrorUi(session, hide, color) {
    $('log').innerHTML = '';
    setFirstColor(color);
    return new GameUI(session, theBoard(), hide, 'local', { menu: () => {}, leave: () => {} });
  },
  home: menu,
});

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  if (duo.mirroring) duo.press(el);
  else if (ui) void ui.click(el);
});
window.addEventListener('hashchange', () => {
  const code = location.hash.slice(1).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!code) return;
  history.replaceState(null, '', location.pathname + location.search);
  duo.linked(code);
});
menu();
duo.open();

// An online game from before a reload takes its seat back; a join link fills in the code box.
void findBackend().then(async (found) => {
  backend = found;
  if (!found) return;
  stereoMenu.setOnline(true);
  room = await found.resume(roomEvents);
  const join = new URLSearchParams(location.search).get('join')?.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (join && !room) {
    stereoMenu.prefill(join);
    history.replaceState(null, '', location.pathname + location.hash);
  }
});
