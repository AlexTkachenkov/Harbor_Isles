import { t } from './i18n/index.ts';
import { logoSvg } from './render/logo.ts';
import { Renderer } from './render/renderer.ts';
import { LocalSession, type Saved } from './session/local.ts';
import { DIFFICULTIES, type Difficulty } from '../../ai/src/index.ts';
import { call, RemoteSession, serverAvailable, watch, type Snapshot, type Ticket } from './session/remote.ts';
import { PLAYER_COLORS } from './theme.ts';
import type { Session } from './session/session.ts';
import { GameUI } from './ui.ts';

const KEY = 'harbor-isles.game.v1';
const TICKET = 'harbor-isles.ticket';
const $ = (id: string) => document.getElementById(id)!;
const hot = (window as unknown as { claude?: { hot?: { data?: unknown; snapshot?: (f: () => unknown) => void; ready?: (f: (d: unknown) => void) => void } } }).claude?.hot;

let ui: GameUI | null = null;
let current: Saved | null = null;
let local: LocalSession | null = null;
let solo = true;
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
  ui = new GameUI(session, renderer, hide, menu);
}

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
      <div class="row modes">
        <button id="modeAi">${t('setup.mode.ai')}</button><button id="modeShared">${t('setup.mode.shared')}</button>
      </div>
      <label>${t('setup.players')}
        <select id="count">${[2, 3, 4].map((n) => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </label>
      <div id="names">${[0, 1, 2, 3].map((i) =>
        `<input id="name${i}" maxlength="14" style="--c:${PLAYER_COLORS[i]}" value="${t('setup.name', { n: i + 1 })}">`).join('')}</div>
      <label id="hideRow" class="check"><input type="checkbox" id="hide" checked> ${t('setup.hide')}</label>
      <label id="levelRow">${t('setup.difficulty')}
        <select id="level">${DIFFICULTIES.map((d) => `<option value="${d}">${t(`setup.${d}`)}</option>`).join('')}</select>
      </label>
      <small id="levelNote">${t('setup.sameAi')}</small>
      <button class="primary" id="start">${t('setup.start')}</button>
      ${resumable ? `<button id="resume">${t('setup.resume')}</button>` : ''}
    </div>`;
  const count = $('count') as HTMLSelectElement;
  const refresh = () => {
    [0, 1, 2, 3].forEach((i) => ($(`name${i}`).hidden = i >= (solo ? 1 : Number(count.value))));
    $('hideRow').hidden = solo;
    $('levelRow').hidden = $('levelNote').hidden = !solo;
    $('modeAi').classList.toggle('on', solo);
    $('modeShared').classList.toggle('on', !solo);
  };
  count.onchange = refresh;
  $('modeAi').onclick = () => { solo = true; refresh(); };
  $('modeShared').onclick = () => { solo = false; refresh(); };
  refresh();
  $('start').onclick = () => {
    const names = Array.from({ length: Number(count.value) }, (_, i) =>
      solo && i ? t('setup.botName', { n: i }) : ($(`name${i}`) as HTMLInputElement).value.trim() || t('setup.name', { n: i + 1 }));
    const difficulty = ($('level') as HTMLSelectElement).value as Difficulty;
    play(LocalSession.create(names, solo ? { hide: false, difficulty } : { hide: ($('hide') as HTMLInputElement).checked }, save));
  };
  if (resumable) $('resume').onclick = () => play(new LocalSession(resumable, save));
  if (online) addOnlineControls();
}

/* ---------- online play (only when served by a game server) ---------- */

let online = false;
let stopWatching: (() => void) | null = null;

function leave() {
  if (!stopWatching) return;
  stopWatching();
  stopWatching = null;
  try { sessionStorage.removeItem(TICKET); } catch { /* nothing kept */ }
}

function errorText(code: string) {
  const text = t(`error.${code}`);
  return text.startsWith('error.') ? t('error.generic') : text;
}

function addOnlineControls() {
  const box = document.createElement('div');
  box.className = 'online';
  box.innerHTML = `
    <input id="myName" maxlength="14" placeholder="${t('online.name')}">
    <button id="create" class="primary">${t('online.create')}</button>
    <div class="row"><input id="code" maxlength="6" placeholder="${t('online.code')}" value="${location.hash.slice(1).replace(/[^A-Za-z0-9]/g, '')}">
    <button id="join">${t('online.join')}</button></div>
    <small id="onlineError"></small><h3>${t('online.local')}</h3>`;
  document.querySelector('#menu .sheet p')!.after(box);
  const value = (id: string) => ($(id) as HTMLInputElement).value.trim();
  const go = async (path: string) => {
    try {
      const reply = await call<Ticket & { error?: string }>(path, { name: value('myName') });
      if (reply.error) $('onlineError').textContent = errorText(reply.error);
      else enter({ code: reply.code, token: reply.token });
    } catch { $('onlineError').textContent = errorText('offline'); }
  };
  $('create').onclick = () => void go('/api/rooms');
  $('join').onclick = () => void go(`/api/rooms/${value('code').replace(/[^A-Za-z0-9]/g, '') || '-'}/join`);
}

/** Show the lobby until the game starts, then the board. */
function enter(ticket: Ticket) {
  leave();
  try { sessionStorage.setItem(TICKET, JSON.stringify(ticket)); } catch { /* a refresh will lose the seat */ }
  let session: RemoteSession | null = null;
  const onSnapshot = (snapshot: Snapshot) => {
    if (session) return session.receive(snapshot);
    if (snapshot.view) {
      session = new RemoteSession(ticket, snapshot);
      return begin(session, false);
    }
    $('menu').innerHTML = `<div class="sheet"><h1>${snapshot.code}</h1><p>${t('online.share')}</p>
      <div class="lobby">${snapshot.names.map((n, i) => `<div style="--c:${PLAYER_COLORS[i]}">${n.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}</div>`).join('')}</div>
      ${snapshot.seat === 0 ? `<button class="primary" id="go" ${snapshot.names.length < 2 ? 'disabled' : ''}>${t('online.start')}</button>` : `<p>${t('online.wait')}</p>`}
      <button id="back">${t('online.leave')}</button></div>`;
    $('back').onclick = menu;
    if (snapshot.seat === 0) $('go').onclick = () => void call(`/api/rooms/${ticket.code}/start`, { token: ticket.token });
  };
  stopWatching = watch(ticket, onSnapshot, menu);
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (el && ui && !(el as HTMLButtonElement).disabled) void ui.click(el);
});
$('canvas').addEventListener('pointerdown', (e) => {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
  ui?.tap(e.clientX - box.left, e.clientY - box.top);
});

function start(data: unknown) {
  const kept = data as Saved | null | undefined;
  if (kept?.state) play(new LocalSession(kept, save));
  else menu();
  void serverAvailable().then((yes) => {
    online = yes;
    if (!yes) return;
    let ticket: Ticket | null = null;
    try { ticket = JSON.parse(sessionStorage.getItem(TICKET) ?? 'null') as Ticket | null; } catch { /* none */ }
    if (ticket) enter(ticket);
    else if (!ui) menu();
  });
}
hot?.snapshot?.(() => (ui ? current : null));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
