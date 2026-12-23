import { t } from './i18n/index.ts';
import { copyText } from './clipboard.ts';
import { logoSvg } from './render/logo.ts';
import { Renderer } from './render/renderer.ts';
import { LocalSession, type Saved } from './session/local.ts';
import { DIFFICULTIES, type Difficulty } from '../../ai/src/index.ts';
import type { OnlineBackend, OnlineRoom, RoomEvents } from './online/backend.ts';
import { serverBackend } from './online/server.ts';
import { serverAvailable } from './session/remote.ts';
import { COLOR_CHOICES, setFirstColor } from './theme.ts';
import type { Session } from './session/session.ts';
import { GameUI } from './ui.ts';
import { toggleVisuals, visuals } from './visuals.ts';

const KEY = 'harbor-isles.game.v1';
const $ = (id: string) => document.getElementById(id)!;
const hot = (window as unknown as { claude?: { hot?: { data?: unknown; snapshot?: (f: () => unknown) => void; ready?: (f: (d: unknown) => void) => void } } }).claude?.hot;

let ui: GameUI | null = null;
let current: Saved | null = null;
let local: LocalSession | null = null;
let solo = true;
let myColor = 0;
const renderer = new Renderer($('canvas') as HTMLCanvasElement);

function load(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return saved?.state?.version === 1 && saved.state.winner === null ? saved : null;
  } catch { return null; }
}
function save(saved: Saved) {
  current = saved;
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private browsing: play without saving */ }
}

function begin(session: Session, hide: boolean) {
  $('menu').hidden = true;
  $('game').hidden = false;
  $('fx').innerHTML = '';
  $('log').innerHTML = '';
  setFirstColor(session instanceof LocalSession ? session.color : 0);
  const role = session instanceof LocalSession ? 'local' : session.seat() === 0 ? 'host' : 'guest';
  // Local games are saved, so the main menu can simply replace them. Online games keep running behind it.
  ui = new GameUI(session, renderer, hide, role, { menu: role === 'local' ? menu : pause, leave: menu });
}

/** The main menu over a running online game: nothing is left or lost until "Leave game". */
function pause() {
  ui?.suspend(true);
  $('game').hidden = true;
  $('menu').hidden = false;
  const sheet = (body: string) => ($('menu').innerHTML = `<div class="sheet"><h1 class="logo">${logoSvg(t('app.title'))}</h1>${body}</div>`);
  const ask = () => {
    sheet(`<p>${t('online.running')}</p>
      <button class="primary" id="return">${t('online.return')}</button>
      <button class="danger" id="abandon">${t('menu.leave')}</button>
      <p>${t('online.keepTab')}</p>`);
    $('return').onclick = () => {
      $('menu').hidden = true;
      $('game').hidden = false;
      ui?.suspend(false);
    };
    $('abandon').onclick = () => {
      sheet(`<p>${t(`menu.leave.${ui?.role ?? 'guest'}`)}</p>
        <button class="primary" id="stay">${t('action.cancel')}</button>
        <button class="danger" id="sure">${t('menu.leaveSure')}</button>`);
      $('stay').onclick = ask;
      $('sure').onclick = menu;
    };
  };
  ask();
}

// Closing the tab gives up an online seat, so ask first.
window.addEventListener('beforeunload', (e) => {
  if (ui && ui.role !== 'local' && ui.unfinished()) e.preventDefault();
});

function play(session: LocalSession) {
  local = session;
  begin(session, session.hide);
  session.wake();
}

function menu() {
  ui = null;
  local?.stop();
  local = null;
  leave();
  $('modal').hidden = true;
  $('game').hidden = true;
  $('menu').hidden = false;
  const saved = current ?? load();
  const resumable = saved && saved.state.winner === null ? saved : null;
  $('menu').innerHTML = `
    <div class="sheet">
      <h1 class="logo">${logoSvg(t('app.title'))}</h1>
      <p>${t('app.tagline')}</p>
      <button id="visuals"></button>
      <div class="row modes">
        <button id="modeAi">${t('setup.mode.ai')}</button><button id="modeShared">${t('setup.mode.shared')}</button>
      </div>
      <label>${t('setup.players')}
        <select id="count">${[2, 3, 4].map((n) => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </label>
      <div id="names">${[0, 1, 2, 3].map((i) =>
        `<input id="name${i}" maxlength="14" style="--c:${COLOR_CHOICES[i]}" value="${t('setup.name', { n: i + 1 })}">`).join('')}</div>
      <div id="colorRow" class="colors" role="group" aria-label="${t('setup.color')}">${COLOR_CHOICES.map((c, i) =>
        `<button id="color${i}" style="--c:${c}" aria-label="${t(`color.${i}`)}"></button>`).join('')}</div>
      <label id="hideRow" class="check"><input type="checkbox" id="hide" checked> ${t('setup.hide')}</label>
      <label id="levelRow">${t('setup.difficulty')}
        <select id="level">${DIFFICULTIES.map((d) => `<option value="${d}">${t(`setup.${d}`)}</option>`).join('')}</select>
      </label>
      <small id="levelNote">${t('setup.sameAi')}</small>
      <button class="primary" id="start">${t('setup.start')}</button>
      ${resumable ? `<button id="resume">${t('setup.resume')}</button>` : ''}
    </div>`;
  const showLook = () => ($('visuals').textContent = t(`visuals.${visuals()}`));
  $('visuals').onclick = () => { toggleVisuals(); showLook(); };
  showLook();
  const count = $('count') as HTMLSelectElement;
  const refresh = () => {
    [0, 1, 2, 3].forEach((i) => ($(`name${i}`).hidden = i >= (solo ? 1 : Number(count.value))));
    $('hideRow').hidden = solo;
    $('colorRow').hidden = !solo;
    $('name0').style.setProperty('--c', COLOR_CHOICES[solo ? myColor : 0]!);
    COLOR_CHOICES.forEach((_, i) => {
      $(`color${i}`).classList.toggle('on', i === myColor);
      $(`color${i}`).setAttribute('aria-pressed', String(i === myColor));
    });
    $('levelRow').hidden = $('levelNote').hidden = !solo;
    $('modeAi').classList.toggle('on', solo);
    $('modeShared').classList.toggle('on', !solo);
  };
  count.onchange = refresh;
  COLOR_CHOICES.forEach((_, i) => ($(`color${i}`).onclick = () => { myColor = i; refresh(); }));
  $('modeAi').onclick = () => { solo = true; refresh(); };
  $('modeShared').onclick = () => { solo = false; refresh(); };
  refresh();
  $('start').onclick = () => {
    const names = Array.from({ length: Number(count.value) }, (_, i) =>
      solo && i ? t('setup.botName', { n: i }) : ($(`name${i}`) as HTMLInputElement).value.trim() || t('setup.name', { n: i + 1 }));
    const difficulty = ($('level') as HTMLSelectElement).value as Difficulty;
    play(LocalSession.create(names, solo ? { hide: false, difficulty, color: myColor } : { hide: ($('hide') as HTMLInputElement).checked }, save));
  };
  if (resumable) $('resume').onclick = () => play(new LocalSession(resumable, save));
  if (online) addOnlineControls(online);
}

/* ---------- online play: a game server if one serves this page, otherwise Firebase ---------- */

let online: OnlineBackend | null = null;
let onlineRoom: OnlineRoom | null = null;

function leave() {
  onlineRoom?.leave();
  onlineRoom = null;
}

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

/** The address that opens this page with the game's code already filled in. */
const joinLink = (code: string) => `${location.origin}${location.pathname}#${code}`;
/** The code in the address, when this page was opened from a join link. */
const linkedCode = () => location.hash.slice(1).replace(/[^A-Za-z0-9]/g, '');
/** A used link is dropped from the address, so a later menu doesn't offer an old game. */
const forgetLink = () => {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
};

const roomEvents: RoomEvents = {
  lobby: (lobby) => {
    $('menu').innerHTML = `<div class="sheet">
      <div class="code-row"><h1 class="code">${lobby.code}</h1><button id="copy">🔗 ${t('online.copy')}</button></div>
      <p>${t('online.share')}</p>
      <div class="lobby">${lobby.names.map((n, i) => `<div style="--c:${COLOR_CHOICES[i]}">${n.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}</div>`).join('')}</div>
      ${lobby.seat === 0 ? `<button class="primary" id="go" ${lobby.names.length < 2 ? 'disabled' : ''}>${t('online.start')}</button>` : `<p>${t('online.wait')}</p>`}
      <small id="onlineError"></small><button id="back">${t('online.leave')}</button></div>`;
    $('back').onclick = menu;
    $('copy').onclick = async () => {
      const button = $('copy');
      const link = joinLink(lobby.code);
      const copied = await copyText(link);
      button.textContent = copied ? `✓ ${t('online.copied')}` : t('online.copyFailed');
      // No clipboard: show the link so it can be selected by hand.
      const note = document.getElementById('onlineError');
      if (!copied && note) { note.className = 'link'; note.textContent = link; }
    };
    if (lobby.seat === 0) $('go').onclick = () => void onlineRoom?.start().catch((e: Error) => ($('onlineError').textContent = errorText(e.message)));
  },
  session: (session) => begin(session, false),
  gone: () => {
    onlineRoom = null;
    menu();
    const note = document.getElementById('onlineError');
    if (note) note.textContent = t('online.closed');
  },
};

function addOnlineControls(backend: OnlineBackend) {
  const box = document.createElement('div');
  box.className = 'online';
  box.innerHTML = `
    <input id="myName" maxlength="14" placeholder="${t('online.name')}">
    <input id="code" maxlength="6" placeholder="${t('online.code')}" autocapitalize="characters" autocomplete="off"
      value="${linkedCode()}">
    <button id="enter" class="primary"></button>
    <small id="onlineError"></small><h3>${t('online.local')}</h3>`;
  $('visuals').after(box);
  const value = (id: string) => ($(id) as HTMLInputElement).value.trim();
  const button = $('enter') as HTMLButtonElement;
  // One button: an empty code box makes a new game, a filled one joins it.
  const label = () => (button.textContent = t(value('code') ? 'online.join' : 'online.create'));
  $('code').oninput = label;
  label();
  if (linkedCode()) $('myName').focus();
  button.onclick = async () => {
    const code = value('code');
    button.disabled = true;
    $('onlineError').textContent = '';
    try {
      const entered = code
        ? await backend.join(code.replace(/[^A-Za-z0-9]/g, ''), value('myName'), roomEvents)
        : await backend.create(value('myName'), roomEvents);
      leave();
      onlineRoom = entered;
      forgetLink();
    } catch (e) {
      const note = document.getElementById('onlineError');
      if (note) note.textContent = errorText((e as Error).message);
    }
    button.disabled = false;
  };
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (el && ui && !(el as HTMLButtonElement).disabled) void ui.click(el);
});
$('canvas').addEventListener('pointerdown', (e) => {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
  ui?.tap(e.clientX - box.left, e.clientY - box.top);
});

// A join link pasted into an open tab only changes the address, so redraw the menu for it.
window.addEventListener('hashchange', () => { if (!ui && !onlineRoom) menu(); });

function start(data: unknown) {
  const kept = data as Saved | null | undefined;
  if (kept?.state) play(new LocalSession(kept, save));
  else menu();
  void findBackend().then(async (backend) => {
    online = backend;
    if (!backend) return;
    onlineRoom = await backend.resume(roomEvents);
    if (!onlineRoom && !ui) menu();
  });
}
hot?.snapshot?.(() => (ui ? current : null));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
