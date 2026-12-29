/**
 * The page: which screen is up, the game on it, and online play. There are two displays, the regular one and stereo
 * (display.ts). Each has a menu and a board of its own in its own part of the page, and only the one in use is in the
 * document, so the ids that GameUI writes to are always that display's. Switching keeps the session, and with it the
 * game or the online seat: only the screen is made again.
 */
import { DIFFICULTIES } from '../../ai/src/index.ts';
import { copyText } from './clipboard.ts';
import { startCursor } from './cursor.ts';
import { display, displayLocked, setDisplay, showDisplay, type Display } from './display.ts';
import { beta } from './edition.ts';
import { createFlatMenu } from './flat-menu.ts';
import { fullButton, showFullScreen, startFullScreen } from './fullscreen.ts';
import { t } from './i18n/index.ts';
import { joinLink, readAddress } from './links.ts';
import type { Lobby, OnlineBackend, OnlineRoom, RoomEvents } from './online/backend.ts';
import { serverBackend } from './online/server.ts';
import { Renderer } from './render/renderer.ts';
import { LocalSession, type Saved } from './session/local.ts';
import { serverAvailable } from './session/remote.ts';
import { pageSaves } from './session/saves.ts';
import type { Session } from './session/session.ts';
import { createDuo, kept as linkedPhones } from './stereo/duo.ts';
import { createStereoGame, type StereoGame } from './stereo/game.ts';
import { createMenu, type Choices, type MenuActions, type MenuView } from './stereo/menu.ts';
import { setFirstColor, setSeatColors } from './theme.ts';
import { showTurnSign } from './turn-sign.ts';
import { GameUI, type Exits, type PairedBoard, type Role, type Shared } from './ui.ts';
import { createZoom, zoomButtons } from './zoom.ts';

const $ = (id: string) => document.getElementById(id)!;
const hot = (window as unknown as { claude?: { hot?: { data?: unknown; snapshot?: (f: () => unknown) => void; ready?: (f: (d: unknown) => void) => void } } }).claude?.hot;

/** The game on screen, whichever display shows it. */
let game: { session: Session; hide: boolean; role: Role } | null = null;
let ui: GameUI | null = null;
let backend: OnlineBackend | null = null;
let room: OnlineRoom | null = null;
/** The online room as last heard, until its game starts. */
let lobby: Lobby | null = null;

/** What the menu has picked. Both displays' menus show and change the same choices. */
const choices: Choices = {
  solo: true, players: 4, color: 0, level: DIFFICULTIES[0], hide: true,
  names: [1, 2, 3, 4].map((n) => t('setup.name', { n })),
  nickname: '', code: '',
};

/** The saved game, also shared with other tabs. */
const saves = pageSaves({
  taken() { menu(t('menu.taken')); },
  changed() { if (!ui && !room) screen().menu.offer(saves.resumable()); },
});

/* ---------- the two displays ---------- */

interface Screen {
  menu: MenuView;
  /** Bring the board on for a session, and give it to the game screen. */
  board(session: Session): Renderer | PairedBoard;
}
interface StereoScreen extends Screen { duo: ReturnType<typeof createDuo> }

const flatPart = $('display');
// In the page before it is copied, so that both displays, and both eyes, have it.
if (beta()) $('board').insertAdjacentHTML('beforeend', `<span class="beta-tag">${t('beta.tag')}</span>`);
/** Each display's part of the page, untouched until that display is first used. */
const parts: Record<Display, HTMLElement> = { stereo: flatPart.cloneNode(true) as HTMLElement, flat: flatPart };
let flat: Screen | null = null;
let stereo: StereoScreen | null = null;

const actions: MenuActions = {
  display(next) {
    if (next === display()) return;
    switchTo(next);
    screen().menu.showSettings();
  },
  start() {
    const { solo, players, color, level, hide } = choices;
    const names = Array.from({ length: players }, (_, i) =>
      solo && i ? t('setup.botName', { n: i }) : choices.names[i]?.trim() || t('setup.name', { n: i + 1 }));
    play(LocalSession.create(names, solo ? { hide: false, difficulty: level, color } : { hide }, saves.open()));
  },
  resume() {
    const saved = saves.game();
    if (saved) play(new LocalSession(saved, saves.open()));
    else screen().menu.offer(null);
  },
  async enter(nickname, code) {
    if (!backend) return t('error.offline');
    try {
      const entered = await (code ? backend.join(code, nickname, roomEvents) : backend.create(nickname, roomEvents));
      room?.leave();
      room = entered;
      // A used link or code is dropped, so a later menu doesn't offer an old game.
      choices.code = '';
      forgetAddress();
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
  copyLink: (code) => copyText(joinLink(location.href, code)),
  // Leaving a running game goes back to the main menu; leaving the room before the game does too.
  leaveOnline: () => menu(),
  returnToGame() {
    $('menu').hidden = true;
    $('game').hidden = false;
    ui?.suspend(false);
  },
};

function flatScreen(): Screen {
  const part = parts.flat;
  const find = <T extends HTMLElement>(id: string) => part.querySelector<T>(`#${id}`)!;
  const renderer = new Renderer(find<HTMLCanvasElement>('canvas'));
  // Before the effects layer, so that banners and messages pass over the buttons.
  find('fx').insertAdjacentHTML('beforebegin', zoomButtons() + fullButton('icon'));
  const zoom = createZoom({
    look: (to, x, y) => renderer.look(to, x, y),
    drag: () => renderer.drag,
    root: find('board'),
    active: () => part.isConnected && !find('game').hidden && Boolean(find('modal').hidden),
  });
  zoom.listen(renderer.canvas, (x, y) => ui?.tap(x, y));
  return {
    menu: createFlatMenu(find('menu'), choices, actions),
    board() {
      find('fx').innerHTML = '';
      // Every game starts with the whole board in view.
      zoom.look(1, 0, 0);
      return renderer;
    },
  };
}

/** Side by side, on one screen or (for games on this device) split over two phones on the same seat (stereo/duo.ts). */
function stereoScreen(): StereoScreen {
  const menuRoot = $('menu'), gameRoot = $('game');
  let board: StereoGame | null = null;
  /** The stereo board, made the first time a game is shown. */
  const theBoard = () => {
    if (board) return board;
    board = createStereoGame(gameRoot, menuRoot, (x, y) => (duo.mirroring ? duo.tap(x, y) : ui?.tap(x, y)));
    duo.boardMade();
    return board;
  };
  const view = createMenu(menuRoot, choices, actions);
  const duo = createDuo({
    menu: menuRoot,
    game: gameRoot,
    board: theBoard,
    ui: () => ui,
    mirrorUi(session, hide, color) {
      $('log').innerHTML = '';
      setFirstColor(color);
      return new GameUI(session, theBoard(), hide, 'local', { menu: () => {}, leave: () => {}, display: () => {} });
    },
    home: menu,
  });
  return {
    menu: view,
    duo,
    board(session) {
      theBoard().show();
      if (session instanceof LocalSession) duo.watch(session);
      return duo.tee(theBoard());
    },
  };
}

/** The display in use, made the first time. It has to be in the document by then (see attach). */
const screen = (): Screen => (display() === 'stereo' ? (stereo ??= stereoScreen()) : (flat ??= flatScreen()));

/** Put the display in use on the page, in place of the other. */
function attach() {
  const part = parts[display()];
  if (!part.isConnected) $('display').replaceWith(part);
  startCursor(display());
  screen().menu.setOnline(backend !== null);
  // Full screen may have come or gone while this display was away.
  showFullScreen();
}

/** Go on in the other display with whatever is on screen: the game, the online room or the menu. */
function switchTo(next: Display, keep = true) {
  if (next === display() || displayLocked()) return;
  stereo?.duo.unlink();
  const paused = ui !== null && $('game').hidden;
  const open = ui?.retire();
  if (keep) setDisplay(next);
  else showDisplay(next);
  attach();
  if (game) {
    begin(open);
    if (paused) pause();
  } else {
    showMenu();
    if (lobby) screen().menu.showLobby(lobby);
    else screen().menu.show(saves.resumable());
  }
  if (next === 'stereo') stereo?.duo.open();
}

/* ---------- a game on screen ---------- */

function showMenu() {
  $('modal').hidden = true;
  $('game').hidden = true;
  $('menu').hidden = false;
}

/** Make the screen for `game`. `open` is what the screen before it had open, when only the display changed. */
function begin(open?: Shared) {
  const { session, hide, role } = game!;
  lobby = null;
  $('menu').hidden = true;
  $('game').hidden = false;
  const board = screen().board(session);
  $('log').innerHTML = '';
  if (session instanceof LocalSession) setFirstColor(session.color);
  else setSeatColors(session.colors);
  // Local games are saved, so the main menu can simply replace them. Online games keep running behind it.
  const exits: Exits = { menu: () => (role === 'local' ? menu() : pause()), leave: () => menu(), display: switchTo };
  ui = new GameUI(session, board, hide, role, exits, open);
}

function play(session: LocalSession) {
  game = { session, hide: session.hide, role: 'local' };
  begin();
  session.wake();
  stereo?.duo.changed();
}

/** The main menu over a running online game: nothing is left or lost until "Leave game". */
function pause() {
  ui?.suspend(true);
  $('game').hidden = true;
  $('menu').hidden = false;
  screen().menu.showRunning(ui?.role === 'host' ? 'host' : 'guest');
}

/** The main menu, with nothing running. `note` says why it came up by itself. */
function menu(note = '') {
  ui?.retire();
  ui = null;
  showTurnSign(null);
  if (game?.session instanceof LocalSession) game.session.stop();
  game = null;
  lobby = null;
  saves.release();
  room?.leave();
  room = null;
  showMenu();
  screen().menu.show(saves.resumable(), note);
  stereo?.duo.changed();
}

// Closing the tab gives up an online seat, so ask first.
window.addEventListener('beforeunload', (e) => {
  if (ui && ui.role !== 'local' && ui.unfinished()) e.preventDefault();
});

document.addEventListener('click', (e) => {
  const at = e.target as HTMLElement;
  // The button under the stereo menu and game.
  if (at.closest('[data-regular]')) return switchTo('flat');
  const el = at.closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  if (stereo?.duo.mirroring) stereo.duo.press(el);
  else if (ui) void ui.click(el);
});

/* ---------- online play: a game server if one serves this page, otherwise Firebase ---------- */

async function findBackend(): Promise<OnlineBackend | null> {
  if (await serverAvailable()) return serverBackend;
  if (!location.protocol.startsWith('http')) return null;
  // Firebase is a separate file, loaded only here. Pages that are a single file skip it.
  const file = './online.js';
  try { return ((await import(file)) as { backend: OnlineBackend }).backend; } catch { return null; }
}

function errorText(code: string) {
  const text = t(`error.${code}`);
  return text.startsWith('error.') ? t('error.generic') : text;
}

const roomEvents: RoomEvents = {
  lobby(next) {
    lobby = next;
    showMenu();
    screen().menu.showLobby(next);
  },
  session(session) {
    // A game that was on screen when a room took over makes way for it.
    ui?.retire();
    if (game?.session instanceof LocalSession) game.session.stop();
    game = { session, hide: false, role: session.seat() === 0 ? 'host' : 'guest' };
    begin();
  },
  gone() {
    room = null;
    menu();
    screen().menu.say(t('online.closed'));
  },
};

/* ---------- opening the page ---------- */

/** Once the address has done its work, a reload or a bookmark opens the page as usual. */
function forgetAddress() {
  if (location.hash || location.search) history.replaceState(null, '', location.pathname);
}

const asked = readAddress(location.href);
if (asked.stereo) setDisplay('stereo');
// Being one of two linked phones needs stereo, whatever this phone usually shows.
if (asked.phone || linkedPhones()) showDisplay('stereo');
if (asked.stereo || asked.phone) forgetAddress();
choices.code = asked.join;

// A link pasted into an open tab only changes the address.
window.addEventListener('hashchange', () => {
  const { join, phone } = readAddress(location.href);
  if (phone) {
    forgetAddress();
    if (!displayLocked()) switchTo('stereo', false);
    stereo?.duo.open(phone);
  } else if (join && !ui && !room) screen().menu.prefill(join);
});

startFullScreen();

function start(data: unknown) {
  attach();
  const kept = data as Saved | null | undefined;
  if (kept?.state) play(new LocalSession(kept, saves.open()));
  else menu();
  stereo?.duo.open(asked.phone);
  void findBackend().then(async (found) => {
    backend = found;
    // Two phones find each other through Firebase, which a game server's own page doesn't have.
    document.documentElement.classList.toggle('no-duo', found === serverBackend);
    if (!found) return;
    screen().menu.setOnline(true);
    // An online game from before a reload takes its seat back; a join link fills in the code box.
    room = await found.resume(roomEvents);
    if (!room && !ui && asked.join) screen().menu.prefill(asked.join);
  });
}
hot?.snapshot?.(() => (ui ? saves.latest() : null));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
