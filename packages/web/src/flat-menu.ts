/**
 * The main menu of the regular display. The choices, buttons and wording are the same as the stereo menu's
 * (stereo/menu.ts), and so is what it offers the page (MenuView); only the layout differs.
 */
import { DIFFICULTIES } from '../../ai/src/index.ts';
import { appearance, setAppearance, type Appearance } from './appearance.ts';
import { cursor, setCursor } from './cursor.ts';
import { display, type Display } from './display.ts';
import { beta } from './edition.ts';
import { fullButton } from './fullscreen.ts';
import { t } from './i18n/index.ts';
import { joinLink } from './links.ts';
import { animations, setAnimations } from './motion.ts';
import type { Lobby, Profile } from './online/backend.ts';
import { createNameBox } from './online/name-box.ts';
import { patch } from './patch.ts';
import { logoSvg } from './render/logo.ts';
import type { Choices, MenuActions, MenuView } from './stereo/menu.ts';
import { COLOR_CHOICES } from './theme.ts';
import { setVisuals, visuals } from './visuals.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createFlatMenu(root: HTMLElement, choices: Choices, actions: MenuActions): MenuView {
  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  /** The settings take the place of the game's setup until "Back". */
  let settings = false;
  /** How far the game on the Resume button is. Null when there is no such button. */
  let resumable: string | null = null;
  /** Why the menu came up by itself, if it did. */
  let notice = '';
  /** Online play is offered once a backend has answered (see setOnline). */
  let online = false;
  let lobby: Lobby | null = null;

  const betaNote = beta() ? `<p class="note">${t('beta.note')} <a href="../">${t('beta.regular')}</a></p>` : '';
  const sheet = (body: string) => `<div class="sheet">${fullButton('icon')}<h1 class="logo">${logoSvg(t('app.title'))}</h1>${betaNote}${body}</div>`;
  const sayOnline = (text: string) => {
    const note = root.querySelector('#onlineError');
    if (note) note.textContent = text;
  };

  /* ---------- the game's setup and the settings ---------- */

  const choice = (id: string, text: string, on: boolean | null = null, extra = '') =>
    `<button data-id="${id}" class="${on ? 'on' : ''} ${extra}"${on === null ? '' : ` aria-pressed="${on}"`}>${text}</button>`;

  function options() {
    const caption = (text: string) => `<h3>${text}</h3>`;
    return `
      ${caption(t('settings.display'))}
      <div class="row">${(['flat', 'stereo'] as const).map((d) => choice(`display-${d}`, t(`settings.${d}`), display() === d)).join('')}</div>
      ${caption(t('settings.graphics'))}
      <div class="row">${(['simple', 'illustrated'] as const).map((v) => choice(`look-${v}`, t(`settings.${v}`), visuals() === v)).join('')}</div>
      ${caption(t('settings.animations'))}
      <div class="row">${choice('motion-on', t('settings.on'), animations())}${choice('motion-off', t('settings.off'), !animations())}</div>
      ${caption(t('settings.appearance'))}
      <div class="row">${(['auto', 'light', 'dark'] as const).map((a) => choice(`appearance-${a}`, t(`settings.${a}`), appearance() === a)).join('')}</div>
      ${caption(t('settings.pointer'))}
      <div class="row">${(['dot', 'mouse'] as const).map((c) => choice(`pointer-${c}`, t(`settings.${c}`), cursor() === c)).join('')}</div>
      ${choice('back', t('settings.back'))}`;
  }

  /** One button: an empty code box makes a new game, a filled one joins it. */
  const enterLabel = () => t(choices.code.trim() ? 'online.join' : 'online.create');

  function setup() {
    const { solo, players, color, level, hide, names } = choices;
    return `
      <p>${t('app.tagline')}</p>
      ${online ? `<div class="online">
        <input id="myName" maxlength="14" placeholder="${t('online.name')}" value="${esc(choices.nickname)}">
        <input id="code" maxlength="6" placeholder="${t('online.code')}" autocapitalize="characters" autocomplete="off" value="${esc(choices.code)}">
        <button id="enter" class="primary">${enterLabel()}</button>
        <small id="onlineError"></small><h3>${t('online.local')}</h3></div>` : ''}
      <div class="row modes">${choice('modeAi', t('setup.mode.ai'), solo)}${choice('modeShared', t('setup.mode.shared'), !solo)}</div>
      <div class="row"><h3>${t('setup.players')}</h3>${[2, 3, 4].map((n) => choice(`players${n}`, String(n), players === n)).join('')}</div>
      <div id="names">${[0, 1, 2, 3].map((i) =>
        `<input data-id="name${i}" maxlength="14" aria-label="${t('stereo.name', { n: i + 1 })}" style="--c:${COLOR_CHOICES[solo ? color : i]}" value="${esc(names[i]!)}" ${i >= (solo ? 1 : players) ? 'hidden' : ''}>`).join('')}</div>
      ${solo
        ? `<div class="colors" role="group" aria-label="${t('setup.color')}">${COLOR_CHOICES.map((c, i) =>
             `<button data-id="color${i}" class="${i === color ? 'on' : ''}" aria-pressed="${i === color}" style="--c:${c}" aria-label="${t(`color.${i}`)}"></button>`).join('')}</div>
           <div class="row">${DIFFICULTIES.map((d) => choice(`level-${d}`, t(`setup.${d}`), level === d)).join('')}</div>`
        : `<div class="row">${choice('hide', t(hide ? 'stereo.hideOn' : 'stereo.hideOff'), hide)}</div>`}
      <div class="row">${choice('start', t('setup.start'), null, 'primary')}${resumable ? choice('resume', `${t('stereo.resume')}<small>${resumable}</small>`) : ''}</div>
      ${notice ? `<p>${notice}</p>` : ''}
      ${choice('settings', t('settings.title'))}`;
  }

  function render() {
    root.innerHTML = sheet(settings ? options() : setup());
    if (settings || !online) return;
    $<HTMLInputElement>('myName').oninput = (e) => { choices.nickname = (e.target as HTMLInputElement).value; };
    const button = $<HTMLButtonElement>('enter');
    $<HTMLInputElement>('code').oninput = (e) => {
      choices.code = (e.target as HTMLInputElement).value;
      button.textContent = enterLabel();
    };
    button.onclick = async () => {
      button.disabled = true;
      sayOnline('');
      const failed = await actions.enter(choices.nickname.trim(), choices.code.replace(/[^A-Za-z0-9]/g, '').toUpperCase());
      if (failed) sayOnline(failed);
      button.disabled = false;
    };
  }

  function press(id: string) {
    if (id === 'start') return actions.start();
    if (id === 'resume') return actions.resume();
    if (id === 'settings' || id === 'back') settings = id === 'settings';
    else if (id.startsWith('display-')) return actions.display(id.slice(8) as Display);
    else if (id.startsWith('look-')) setVisuals(id === 'look-simple' ? 'simple' : 'illustrated');
    else if (id.startsWith('motion-')) setAnimations(id === 'motion-on');
    else if (id.startsWith('appearance-')) setAppearance(id.slice(11) as Appearance);
    else if (id.startsWith('pointer-')) setCursor(id === 'pointer-mouse' ? 'mouse' : 'dot');
    else if (id === 'modeAi') choices.solo = true;
    else if (id === 'modeShared') choices.solo = false;
    else if (id === 'hide') choices.hide = !choices.hide;
    else if (id.startsWith('players')) choices.players = Number(id.slice(7));
    else if (id.startsWith('color')) choices.color = Number(id.slice(5));
    else {
      const level = DIFFICULTIES.find((d) => `level-${d}` === id);
      if (level) choices.level = level;
    }
    render();
  }
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
    if (el instanceof HTMLButtonElement) press(el.dataset.id!);
  });
  root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.id?.startsWith('name')) choices.names[Number(el.dataset.id.slice(4))] = el.value;
  });

  /* ---------- the online room, until the game starts ---------- */

  /** Change this player's name or colour in the lobby. */
  const change = async (profile: Profile) => sayOnline((await actions.change(profile)) ?? '');
  const nameBox = createNameBox((name) => change({ name }));

  function drawLobby(room: Lobby) {
    const color = room.colors[room.seat]!;
    const html = `<div class="sheet">
      <div class="code-row"><h1 class="code">${room.code}</h1><button id="copy">🔗 ${t('online.copy')}</button></div>
      <p>${t('online.share')}</p>
      <h3>${t('online.players')}</h3>
      <div class="lobby">${room.names.map((n, i) => `<div style="--c:${COLOR_CHOICES[room.colors[i]!]}">${esc(n)}</div>`).join('')}</div>
      <h3>${t('online.you')}</h3>
      <input id="lobbyName" maxlength="14" autocomplete="off" spellcheck="false" aria-label="${t('online.name')}" style="--c:${COLOR_CHOICES[color]}" value="${esc(nameBox.value(room.names[room.seat]!))}">
      <div class="colors" id="lobbyColors" role="group" aria-label="${t('setup.color')}">${COLOR_CHOICES.map((c, i) => {
        const taken = i !== color && room.colors.includes(i);
        const label = taken ? t('color.taken', { color: t(`color.${i}`) }) : t(`color.${i}`);
        return `<button data-color="${i}" class="${i === color ? 'on' : ''}" aria-pressed="${i === color}" ${taken ? 'disabled' : ''} style="--c:${c}" aria-label="${label}" title="${label}"></button>`;
      }).join('')}</div>
      ${room.seat === 0 ? `<button class="primary" id="go" ${room.names.length < 2 ? 'disabled' : ''}>${t('online.start')}</button>` : `<p>${t('online.wait')}</p>`}
      <small id="onlineError"></small><div class="row"><button id="back">${t('online.leave')}</button>${fullButton()}</div></div>`;
    // Somebody else coming or going must not disturb a name being typed.
    if (root.querySelector('#lobbyName')) patch(root, html);
    else root.innerHTML = html;
    $('back').onclick = () => actions.leaveOnline();
    $('copy').onclick = async () => {
      const copied = await actions.copyLink(room.code);
      $('copy').textContent = copied ? `✓ ${t('online.copied')}` : t('online.copyFailed');
      // No clipboard: show the link so it can be selected by hand.
      const note = root.querySelector('#onlineError');
      if (!copied && note) { note.className = 'link'; note.textContent = joinLink(location.href, room.code); }
    };
    const input = $<HTMLInputElement>('lobbyName');
    input.oninput = () => nameBox.type(input.value);
    input.onkeydown = (e) => { if (e.key === 'Enter') input.blur(); };
    input.onblur = () => {
      void nameBox.send();
      nameBox.left();
      input.value = nameBox.value(room.names[room.seat]!);
    };
    $('lobbyColors').onclick = (e) => {
      const picked = (e.target as HTMLElement).closest<HTMLElement>('[data-color]')?.dataset.color;
      if (picked !== undefined && Number(picked) !== color) void change({ color: Number(picked) });
    };
    if (room.seat === 0) $('go').onclick = async () => {
      await nameBox.send();
      const failed = await actions.startOnline();
      if (failed) sayOnline(failed);
    };
  }

  /* ---------- the menu over a running online game ---------- */

  function drawRunning(role: 'host' | 'guest') {
    root.innerHTML = sheet(`<p>${t('online.running')}</p>
      <button class="primary" id="return">${t('online.return')}</button>
      <button class="danger" id="abandon">${t('menu.leave')}</button>
      <p>${t('online.keepTab')}</p>`);
    $('return').onclick = () => actions.returnToGame();
    $('abandon').onclick = () => {
      root.innerHTML = sheet(`<p>${t(`menu.leave.${role}`)}</p>
        <button class="primary" id="stay">${t('action.cancel')}</button>
        <button class="danger" id="sure">${t('menu.leaveSure')}</button>`);
      $('stay').onclick = () => drawRunning(role);
      $('sure').onclick = () => actions.leaveOnline();
    };
  }

  /** Whether the setup or the settings are what is on screen, so they may be drawn again. */
  let home = true;
  const again = () => { if (home) render(); };
  return {
    show(progress, why = '') {
      resumable = progress;
      notice = why;
      settings = false;
      lobby = null;
      home = true;
      render();
    },
    showSettings() {
      settings = true;
      again();
    },
    offer(progress) {
      if (progress === resumable) return;
      resumable = progress;
      again();
    },
    setOnline(available) {
      if (online === available) return;
      online = available;
      again();
    },
    prefill(code) {
      choices.code = code;
      again();
      root.querySelector<HTMLInputElement>('#myName')?.focus();
    },
    showLobby(next) {
      if (lobby?.code !== next.code) nameBox.reset();
      lobby = next;
      home = false;
      drawLobby(next);
    },
    showRunning(role) {
      home = false;
      drawRunning(role);
    },
    say: sayOnline,
  };
}
