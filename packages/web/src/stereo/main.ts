/**
 * The stereogram edition, served at /stereo/. Games on this device only: no online play.
 * The menu (menu.ts) and the game screen (game.ts) are both side-by-side pairs, on one screen
 * or split over two phones on the same seat (duo.ts).
 */
import { LocalSession, type Saved } from '../session/local.ts';
import { t } from '../i18n/index.ts';
import { setFirstColor } from '../theme.ts';
import { GameUI } from '../ui.ts';
import { createDuo } from './duo.ts';
import { createStereoGame, type StereoGame } from './game.ts';
import { createMenu, type Choices } from './menu.ts';

// Its own saved game, so it never touches the one on the main page.
const KEY = 'harbor-isles.stereo.game.v1';
const $ = (id: string) => document.getElementById(id)!;

let ui: GameUI | null = null;
let current: Saved | null = null;
let local: LocalSession | null = null;
let board: StereoGame | null = null;

function load(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return saved?.state?.version === 1 ? saved : null;
  } catch { return null; }
}
function save(saved: Saved) {
  current = saved;
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private browsing: play without saving */ }
}
const resumable = () => {
  const saved = current ?? load();
  return saved && saved.state.winner === null ? saved : null;
};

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
  ui = new GameUI(session, duo.tee(theBoard()), session.hide, 'local', { menu, leave: menu });
  session.wake();
  duo.changed();
}

const stereoMenu = createMenu($('menu'), choices, {
  start() {
    const { solo, players, color, level, hide } = choices;
    const names = Array.from({ length: players }, (_, i) =>
      solo && i ? t('setup.botName', { n: i }) : choices.names[i]?.trim() || t('setup.name', { n: i + 1 }));
    play(LocalSession.create(names, solo ? { hide: false, difficulty: level, color } : { hide }, save));
  },
  resume() {
    const saved = resumable();
    if (saved) play(new LocalSession(saved, save));
  },
});

function menu() {
  ui = null;
  local?.stop();
  local = null;
  $('modal').hidden = true;
  $('game').hidden = true;
  $('menu').hidden = false;
  stereoMenu.show(resumable() !== null);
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
