/**
 * The stereogram edition, served at /stereo/. Games on this device only: no online play.
 * The menu is a stereogram (menu.ts); the game screen is still the ordinary one.
 */
import { Renderer } from '../render/renderer.ts';
import { LocalSession, type Saved } from '../session/local.ts';
import { t } from '../i18n/index.ts';
import { setFirstColor } from '../theme.ts';
import { GameUI } from '../ui.ts';
import { createMenu, type Choices } from './menu.ts';

// Its own saved game, so it never touches the one on the main page.
const KEY = 'harbor-isles.stereo.game.v1';
const $ = (id: string) => document.getElementById(id)!;

let ui: GameUI | null = null;
let current: Saved | null = null;
let local: LocalSession | null = null;
const renderer = new Renderer($('canvas') as HTMLCanvasElement);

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

function play(session: LocalSession) {
  local = session;
  $('menu').hidden = true;
  $('game').hidden = false;
  $('fx').innerHTML = '';
  $('log').innerHTML = '';
  setFirstColor(session.color);
  ui = new GameUI(session, renderer, session.hide, 'local', { menu, leave: menu });
  session.wake();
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
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (el && ui && !(el as HTMLButtonElement).disabled) void ui.click(el);
});
$('canvas').addEventListener('pointerdown', (e) => {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
  ui?.tap(e.clientX - box.left, e.clientY - box.top);
});

menu();
