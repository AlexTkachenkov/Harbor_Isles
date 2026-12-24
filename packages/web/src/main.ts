import { t } from './i18n/index.ts';
import { copyText } from './clipboard.ts';
import { logoSvg } from './render/logo.ts';
import { Renderer } from './render/renderer.ts';
import { LocalSession, type Saved } from './session/local.ts';
import { DIFFICULTIES, type Difficulty } from '../../ai/src/index.ts';
import type { OnlineBackend, OnlineRoom, Profile, RoomEvents } from './online/backend.ts';
import { readSaved } from './online/move.ts';
import { createMover } from './online/mover.ts';
import { createNameBox } from './online/name-box.ts';
import { serverBackend } from './online/server.ts';
import { serverAvailable } from './session/remote.ts';
import { COLOR_CHOICES, setFirstColor, setSeatColors } from './theme.ts';
import { patch } from './patch.ts';
import { pageSaves } from './session/saves.ts';
import type { Session } from './session/session.ts';
import { showTurnSign } from './turn-sign.ts';
import { GameUI } from './ui.ts';
import { appearance, setAppearance, type Appearance } from './appearance.ts';
import { cursor, setCursor, startCursor } from './cursor.ts';
import { animations, setAnimations } from './motion.ts';
import { setVisuals, visuals } from './visuals.ts';
import { createZoom, zoomButtons } from './zoom.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hot = (window as unknown as { claude?: { hot?: { data?: unknown; snapshot?: (f: () => unknown) => void; ready?: (f: (d: unknown) => void) => void } } }).claude?.hot;

startCursor('flat');
let ui: GameUI | null = null;
let local: LocalSession | null = null;
let solo = true;
let myColor = 0;
const renderer = new Renderer($('canvas') as HTMLCanvasElement);
// Before the effects layer, so that banners and messages pass over the buttons.
$('fx').insertAdjacentHTML('beforebegin', zoomButtons());
const zoom = createZoom({
  look: (to, x, y) => renderer.look(to, x, y),
  drag: () => renderer.drag,
  root: $('board'),
  active: () => !$('game').hidden && Boolean($('modal').hidden),
});
zoom.listen(renderer.canvas, (x, y) => ui?.tap(x, y));

const saves = pageSaves({
  taken() {
    menu();
    notice = t('menu.taken');
    drawMenu();
  },
  changed() {
    if (!ui && !onlineRoom && saves.resumable() !== resumable) drawMenu();
  },
});

function begin(session: Session, hide: boolean) {
  $('menu').hidden = true;
  $('game').hidden = false;
  $('fx').innerHTML = '';
  $('log').innerHTML = '';
  // Every game starts with the whole board in view.
  zoom.look(1, 0, 0);
  if (session instanceof LocalSession) setFirstColor(session.color);
  else setSeatColors(session.colors);
  const role = session instanceof LocalSession ? 'local' : session.seat() === 0 ? 'host' : 'guest';
  // Local games are saved, so the main menu can simply replace them. Online games keep running behind it.
  ui = new GameUI(session, renderer, hide, role, { menu: role === 'local' ? menu : pause, leave: menu, move: mover });
}

const mover = createMover({
  backend: () => online,
  what() {
    const saved = local && saves.latest();
    return saved ? { saved: JSON.stringify(saved) } : onlineRoom && { room: onlineRoom };
  },
  link: joinLink,
  errorText,
  refresh: () => ui?.refresh(),
  done(moved) {
    if ('saved' in moved) saves.drop();
    menu();
    notice = t('move.done');
    drawMenu();
  },
});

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

/**
 * What the main menu has picked. The choices, buttons and wording are the same as the stereo menu's
 * (stereo/menu.ts); only the layout differs.
 */
const picks = {
  players: 4,
  level: DIFFICULTIES[0] as Difficulty,
  hide: true,
  names: [1, 2, 3, 4].map((n) => t('setup.name', { n })),
};
/** The settings take the place of the game's setup until "Back". */
let settings = false;
/** Why the menu came up by itself, if it did. */
let notice = '';
/** How far the game on the Resume button is. Null when there is no such button. */
let resumable: string | null = null;

function menu() {
  ui = null;
  mover.close();
  showTurnSign(null);
  local?.stop();
  local = null;
  saves.release();
  leave();
  $('modal').hidden = true;
  $('game').hidden = true;
  $('menu').hidden = false;
  settings = false;
  notice = '';
  drawMenu();
}

function drawMenu() {
  resumable = saves.resumable();
  // Pressing a button draws the menu again, so keep what was typed in the online boxes.
  const typed = { myName: (document.getElementById('myName') as HTMLInputElement | null)?.value, code: (document.getElementById('code') as HTMLInputElement | null)?.value };
  const choice = (id: string, text: string, on: boolean | null = null, extra = '') =>
    `<button data-id="${id}" class="${on ? 'on' : ''} ${extra}"${on === null ? '' : ` aria-pressed="${on}"`}>${text}</button>`;
  const caption = (text: string) => `<h3>${text}</h3>`;
  const options = `
    ${caption(t('settings.graphics'))}
    <div class="row">${(['simple', 'illustrated'] as const).map((v) => choice(`look-${v}`, t(`settings.${v}`), visuals() === v)).join('')}</div>
    ${caption(t('settings.animations'))}
    <div class="row">${choice('motion-on', t('settings.on'), animations())}${choice('motion-off', t('settings.off'), !animations())}</div>
    ${caption(t('settings.appearance'))}
    <div class="row">${(['auto', 'light', 'dark'] as const).map((a) => choice(`appearance-${a}`, t(`settings.${a}`), appearance() === a)).join('')}</div>
    ${caption(t('settings.pointer'))}
    <div class="row">${(['dot', 'mouse'] as const).map((c) => choice(`pointer-${c}`, t(`settings.${c}`), cursor() === c)).join('')}</div>
    ${choice('back', t('settings.back'))}`;
  const setup = `
    <p>${t('app.tagline')}</p>
    <div id="onlineSlot"></div>
    <div class="row modes">${choice('modeAi', t('setup.mode.ai'), solo)}${choice('modeShared', t('setup.mode.shared'), !solo)}</div>
    <div class="row"><h3>${t('setup.players')}</h3>${[2, 3, 4].map((n) => choice(`players${n}`, String(n), picks.players === n)).join('')}</div>
    <div id="names">${[0, 1, 2, 3].map((i) =>
      `<input data-id="name${i}" maxlength="14" aria-label="${t('stereo.name', { n: i + 1 })}" style="--c:${COLOR_CHOICES[solo ? myColor : i]}" value="${esc(picks.names[i]!)}" ${i >= (solo ? 1 : picks.players) ? 'hidden' : ''}>`).join('')}</div>
    ${solo
      ? `<div class="colors" role="group" aria-label="${t('setup.color')}">${COLOR_CHOICES.map((c, i) =>
           `<button data-id="color${i}" class="${i === myColor ? 'on' : ''}" aria-pressed="${i === myColor}" style="--c:${c}" aria-label="${t(`color.${i}`)}"></button>`).join('')}</div>
         <div class="row">${DIFFICULTIES.map((d) => choice(`level-${d}`, t(`setup.${d}`), picks.level === d)).join('')}</div>`
      : `<div class="row">${choice('hide', t(picks.hide ? 'stereo.hideOn' : 'stereo.hideOff'), picks.hide)}</div>`}
    <div class="row">${choice('start', t('setup.start'), null, 'primary')}${resumable ? choice('resume', `${t('stereo.resume')}<small>${resumable}</small>`) : ''}</div>
    ${notice ? `<p>${notice}</p>` : ''}
    ${choice('settings', t('settings.title'))}`;
  $('menu').innerHTML = `<div class="sheet"><h1 class="logo">${logoSvg(t('app.title'))}</h1>${settings ? options : setup}</div>`;
  if (!settings && online) {
    addOnlineControls(online);
    if (typed.myName !== undefined) ($('myName') as HTMLInputElement).value = typed.myName;
    if (typed.code) ($('code') as HTMLInputElement).value = typed.code;
  }
}

function pressMenu(id: string) {
  if (id === 'start') {
    const names = Array.from({ length: picks.players }, (_, i) =>
      solo && i ? t('setup.botName', { n: i }) : picks.names[i]?.trim() || t('setup.name', { n: i + 1 }));
    return play(LocalSession.create(names, solo ? { hide: false, difficulty: picks.level, color: myColor } : { hide: picks.hide }, saves.open()));
  }
  if (id === 'resume') {
    const saved = saves.game();
    return saved ? play(new LocalSession(saved, saves.open())) : drawMenu();
  }
  if (id === 'settings' || id === 'back') settings = id === 'settings';
  else if (id.startsWith('look-')) setVisuals(id === 'look-simple' ? 'simple' : 'illustrated');
  else if (id.startsWith('motion-')) setAnimations(id === 'motion-on');
  else if (id.startsWith('appearance-')) setAppearance(id.slice(11) as Appearance);
  else if (id.startsWith('pointer-')) setCursor(id === 'pointer-mouse' ? 'mouse' : 'dot');
  else if (id === 'modeAi') solo = true;
  else if (id === 'modeShared') solo = false;
  else if (id === 'hide') picks.hide = !picks.hide;
  else if (id.startsWith('players')) picks.players = Number(id.slice(7));
  else if (id.startsWith('color')) myColor = Number(id.slice(5));
  else {
    const level = DIFFICULTIES.find((d) => `level-${d}` === id);
    if (level) picks.level = level;
  }
  drawMenu();
}

$('menu').addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
  if (el instanceof HTMLButtonElement) pressMenu(el.dataset.id!);
});
$('menu').addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.id?.startsWith('name')) picks.names[Number(el.dataset.id.slice(4))] = el.value;
});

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
function joinLink(code: string) { return `${location.origin}${location.pathname}#${code}`; }
/** The code in the address, when this page was opened from a join link. */
const linkedCode = () => location.hash.slice(1).replace(/[^A-Za-z0-9]/g, '');
/** A used link is dropped from the address, so a later menu doesn't offer an old game. */
const forgetLink = () => {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
};

/** The code of the room on screen. */
let room = '';
const sayOnline = (text: string) => {
  const note = document.getElementById('onlineError');
  if (note) note.textContent = text;
};
/** Change this player's name or colour in the lobby. */
async function change(profile: Profile) {
  try {
    await onlineRoom?.change(profile);
    sayOnline('');
  } catch (e) { sayOnline(errorText((e as Error).message)); }
}
const nameBox = createNameBox((name) => change({ name }));

const roomEvents: RoomEvents = {
  lobby: (lobby) => {
    if (room !== lobby.code) nameBox.reset();
    room = lobby.code;
    const color = lobby.colors[lobby.seat]!;
    const html = `<div class="sheet">
      <div class="code-row"><h1 class="code">${lobby.code}</h1><button id="copy">🔗 ${t('online.copy')}</button></div>
      <p>${t('online.share')}</p>
      <h3>${t('online.players')}</h3>
      <div class="lobby">${lobby.names.map((n, i) => `<div style="--c:${COLOR_CHOICES[lobby.colors[i]!]}">${esc(n)}</div>`).join('')}</div>
      <h3>${t('online.you')}</h3>
      <input id="lobbyName" maxlength="14" autocomplete="off" spellcheck="false" aria-label="${t('online.name')}" style="--c:${COLOR_CHOICES[color]}" value="${esc(nameBox.value(lobby.names[lobby.seat]!))}">
      <div class="colors" id="lobbyColors" role="group" aria-label="${t('setup.color')}">${COLOR_CHOICES.map((c, i) => {
        const taken = i !== color && lobby.colors.includes(i);
        const label = taken ? t('color.taken', { color: t(`color.${i}`) }) : t(`color.${i}`);
        return `<button data-color="${i}" class="${i === color ? 'on' : ''}" aria-pressed="${i === color}" ${taken ? 'disabled' : ''} style="--c:${c}" aria-label="${label}" title="${label}"></button>`;
      }).join('')}</div>
      ${lobby.seat === 0 ? `<button class="primary" id="go" ${lobby.names.length < 2 ? 'disabled' : ''}>${t('online.start')}</button>` : `<p>${t('online.wait')}</p>`}
      <small id="onlineError"></small><button id="back">${t('online.leave')}</button></div>`;
    // Somebody else coming or going must not disturb a name being typed.
    if (document.getElementById('lobbyName')) patch($('menu'), html);
    else $('menu').innerHTML = html;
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
    const input = $('lobbyName') as HTMLInputElement;
    input.oninput = () => nameBox.type(input.value);
    input.onkeydown = (e) => { if (e.key === 'Enter') input.blur(); };
    input.onblur = () => {
      void nameBox.send();
      nameBox.left();
      input.value = nameBox.value(lobby.names[lobby.seat]!);
    };
    $('lobbyColors').onclick = (e) => {
      const picked = (e.target as HTMLElement).closest<HTMLElement>('[data-color]')?.dataset.color;
      if (picked !== undefined && Number(picked) !== color) void change({ color: Number(picked) });
    };
    if (lobby.seat === 0) $('go').onclick = async () => {
      await nameBox.send();
      await onlineRoom?.start().catch((e: Error) => sayOnline(errorText(e.message)));
    };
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
  $('onlineSlot').replaceWith(box);
  const value = (id: string) => ($(id) as HTMLInputElement).value.trim();
  const button = $('enter') as HTMLButtonElement;
  // One button: an empty code box makes a new game, a filled one joins it.
  const label = () => (button.textContent = t(value('code') ? 'online.join' : 'online.create'));
  /** A code may bring a game over from another device, which needs no name: the button then says so. */
  const look = async () => {
    label();
    const code = value('code');
    if (code.length !== 6 || !await backend.move?.waits(code).catch(() => false)) return false;
    if (!button.isConnected || value('code') !== code) return false;
    button.textContent = t('move.here');
    return true;
  };
  $('code').oninput = () => void look();
  label();
  if (linkedCode()) {
    $('myName').focus();
    void look().then((moving) => { if (moving) button.focus(); });
  }
  button.onclick = async () => {
    const code = value('code');
    button.disabled = true;
    $('onlineError').textContent = '';
    try {
      if (code && backend.move && await backend.move.waits(code)) {
        const moved = await backend.move.take(code, roomEvents);
        forgetLink();
        if ('saved' in moved) return play(new LocalSession(readSaved(moved.saved)!, saves.open()));
        onlineRoom = moved.room;
        return;
      }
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

// A join link pasted into an open tab only changes the address, so redraw the menu for it.
window.addEventListener('hashchange', () => { if (!ui && !onlineRoom) menu(); });

function start(data: unknown) {
  const kept = data as Saved | null | undefined;
  if (kept?.state) play(new LocalSession(kept, saves.open()));
  else menu();
  void findBackend().then(async (backend) => {
    online = backend;
    if (!backend) return;
    onlineRoom = await backend.resume(roomEvents);
    if (!onlineRoom && !ui) menu();
  });
}
hot?.snapshot?.(() => (ui ? saves.latest() : null));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
