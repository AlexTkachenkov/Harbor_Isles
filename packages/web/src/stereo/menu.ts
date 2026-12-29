/**
 * The main menu in side-by-side stereo: the same menu drawn twice, one copy per eye, with each
 * part moved sideways by a few pixels according to how near it should look. Looking "through" the
 * screen merges the two into one menu with depth. Both copies are real controls and stay in step.
 */
import { beta, key } from '../edition.ts';
import { DIFFICULTIES, type Difficulty } from '../../../ai/src/index.ts';
import { display, displayLocked, type Display } from '../display.ts';
import { t } from '../i18n/index.ts';
import { joinLink } from '../links.ts';
import { logoSvg } from '../render/logo.ts';
import { appearance, setAppearance, type Appearance } from '../appearance.ts';
import { cursor, setCursor } from '../cursor.ts';
import { fullButton } from '../fullscreen.ts';
import { animations, setAnimations } from '../motion.ts';
import type { Lobby, Profile } from '../online/backend.ts';
import { createNameBox } from '../online/name-box.ts';
import { patch } from '../patch.ts';
import { COLOR_CHOICES } from '../theme.ts';
import { setVisuals, visuals } from '../visuals.ts';
import { attachPointer, type AttachedPointer } from './pointer.ts';

export interface Choices {
  solo: boolean;
  players: number;
  color: number;
  level: Difficulty;
  hide: boolean;
  names: string[];
  /** The two online boxes. */
  nickname: string;
  code: string;
}
export interface MenuActions {
  /** Switch between the regular and the stereo display. */
  display(next: Display): void;
  start(): void;
  resume(): void;
  /** Online play. Each answers with an error text to show, or null when it went through. */
  enter(nickname: string, code: string): Promise<string | null>;
  startOnline(): Promise<string | null>;
  /** Change this player's name or colour in the online room. */
  change(profile: Profile): Promise<string | null>;
  /** Copy the link that opens this page with the game's code filled in. */
  copyLink(code: string): Promise<boolean>;
  leaveOnline(): void;
  returnToGame(): void;
}
/** What a menu can be told to show. The regular display's (flat-menu.ts) and this one are the same to the page. */
export interface MenuView {
  /** The game's setup. Call each time the menu comes on screen. `why` says why it came up by itself. */
  show(progress: string | null, why?: string): void;
  /** The settings, when the display was switched from there. */
  showSettings(): void;
  /** The game to resume changed in another tab. */
  offer(progress: string | null): void;
  /** A backend answered: show the online boxes (or take them away). */
  setOnline(available: boolean): void;
  /** Fill in the code box, for a join link. */
  prefill(joinCode: string): void;
  /** The online room, until the game starts. */
  showLobby(next: Lobby): void;
  /** The main menu over a running online game. */
  showRunning(seat: 'host' | 'guest'): void;
  /** A line of red text under the online boxes. */
  say(text: string): void;
}

/** What the menu shows: the game's setup, its settings, the online room, or "your online game is still running". */
type Page = 'setup' | 'settings' | 'lobby' | 'running' | 'sure';

/** Sideways movement of the logo's parts per depth step, in the logo's own units. */
const LOGO_SHIFT = 1.4;
/** Width of one copy in pixels. Wider than this default and most eyes struggle to merge them. */
const SIZE = { usual: 250, min: 160, max: 430, step: 20 };
const GAP = 12;
const SIZE_KEY = key('stereo.size');

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createMenu(root: HTMLElement, choices: Choices, actions: MenuActions): MenuView {
  root.classList.add('stereo');
  root.innerHTML = `
    <div class="stereo-view"><div class="eyes"><div class="eye" data-side="0"></div><div class="eye" data-side="1" aria-hidden="true"></div></div></div>
    <div class="stereo-bar">
      <span id="stereoHint">${t('stereo.hint')}</span>
      <button id="smaller">− ${t('stereo.smaller')}</button>
      <button id="bigger">+ ${t('stereo.bigger')}</button>
      <button id="cross" aria-pressed="false">${t('stereo.cross')}</button>
      <button data-regular>${t('stereo.regular')}</button>
      ${fullButton()}
    </div>`;
  const view = root.querySelector<HTMLElement>('.stereo-view')!;
  const eyes = [...root.querySelectorAll<HTMLElement>('.eye')];
  /** How far the game on the Resume button is. Null when there is no such button. */
  let resumable: string | null = null;
  /** Why the menu came up by itself, if it did. */
  let reason = '';
  let page: Page = 'setup';
  /** Online play is offered once a backend has answered (see setOnline). */
  let online = false;
  let busy = false;
  let notice = '';
  let lobby: Lobby | null = null;
  /** Change this player's name or colour in the online room, and say so if it could not be done. */
  const change = async (profile: Profile) => {
    notice = (await actions.change(profile).catch(() => t('error.offline'))) ?? '';
    render();
  };
  const nameBox = createNameBox((name) => change({ name }));
  /** Which seat leaves a running online game: leaving ends it for everyone when it is the host. */
  let role: 'host' | 'guest' = 'guest';
  /** After "Copy link": whether it worked, and the link to select by hand when it didn't. */
  let copied: { ok: boolean; link: string } | null = null;
  let cross = false;
  let pointer: AttachedPointer | null = null;
  let size = SIZE.usual;
  try { size = Number(localStorage.getItem(SIZE_KEY)) || SIZE.usual; } catch { /* private browsing */ }

  /** One copy of the menu. `side` is 0 for the left one. */
  function markup(side: number): string {
    // Nearer things move inwards for eyes looking through the screen, outwards for crossed eyes.
    const way = (side ? -1 : 1) * (cross ? -1 : 1);
    const tab = side ? ' tabindex="-1"' : '';
    const button = (id: string, text: string, on: boolean | null = null, extra = '', style = '', disabled = false) =>
      `<button class="z ${on ? 'on' : ''} ${extra}" data-id="${id}"${tab}${disabled ? ' disabled' : ''}${on === null ? '' : ` aria-pressed="${on}"`} style="${style}"><span class="z">${text}</span></button>`;
    const fields = Array.from({ length: choices.solo ? 1 : choices.players }, (_, i) =>
      `<input class="z" data-id="name${i}"${tab} maxlength="14" autocomplete="off" spellcheck="false" style="--c:${COLOR_CHOICES[choices.solo ? choices.color : i]}" aria-label="${t('stereo.name', { n: i + 1 })}" value="${esc(choices.names[i] ?? '')}">`).join('');
    const caption = (text: string) => `<div class="line"><span class="z caption">${text}</span></div>`;
    const options = `
      <div class="opts">
        ${displayLocked() ? '' : `${caption(t('settings.display'))}
        <div class="pair">${(['flat', 'stereo'] as const).map((d) => button(`display-${d}`, t(`settings.${d}`), display() === d)).join('')}</div>`}
        ${caption(t('settings.graphics'))}
        <div class="pair">${(['simple', 'illustrated'] as const).map((v) => button(`look-${v}`, t(`settings.${v}`), visuals() === v)).join('')}</div>
        ${caption(t('settings.animations'))}
        <div class="pair">${button('motion-on', t('settings.on'), animations())}${button('motion-off', t('settings.off'), !animations())}</div>
        ${caption(t('settings.appearance'))}
        <div class="line">${(['auto', 'light', 'dark'] as const).map((a) => button(`appearance-${a}`, t(`settings.${a}`), appearance() === a)).join('')}</div>
        ${caption(t('settings.pointer'))}
        <div class="pair">${(['dot', 'mouse'] as const).map((c) => button(`pointer-${c}`, t(`settings.${c}`), cursor() === c)).join('')}</div>
        <div class="line">${button('back', t('settings.back'))}</div>
      </div>`;
    const note = (text: string, color = '') => `<div class="line"><span class="z caption" style="flex:1;font-weight:400;text-align:center;${color && `color:${color}`}">${esc(text)}</span></div>`;
    const onlineBlock = online ? `
        ${caption(t('online.title'))}
        <input class="z" data-id="myName"${tab} maxlength="14" autocomplete="off" spellcheck="false" style="--c:${COLOR_CHOICES[0]}" placeholder="${t('online.name')}" aria-label="${t('online.name')}" value="${esc(choices.nickname)}">
        <input class="z" data-id="code"${tab} maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" style="--c:var(--line)" placeholder="${t('online.code')}" aria-label="${t('online.code')}" value="${esc(choices.code)}">
        <div class="line">${button('enter', t(choices.code.trim() ? 'online.join' : 'online.create'), null, 'primary')}</div>
        ${notice ? note(notice, '#c8434f') : ''}
        ${caption(t('online.local'))}` : '';
    const setup = `
      <div class="opts">
        ${onlineBlock}
        <div class="pair">${button('modeAi', t('setup.mode.ai'), choices.solo)}${button('modeShared', t('setup.mode.shared'), !choices.solo)}</div>
        <div class="line"><span class="z caption">${t('setup.players')}</span>${[2, 3, 4].map((n) => button(`players${n}`, String(n), choices.players === n)).join('')}</div>
        <div class="${choices.solo ? '' : 'pair'}">${fields}</div>
        ${choices.solo
          ? `<div class="line swatches">${COLOR_CHOICES.map((c, i) =>
              button(`color${i}`, `<b class="sr">${t(`color.${i}`)}</b>`, choices.color === i, 'swatch', `--c:${c}`)).join('')}</div>
             <div class="line">${DIFFICULTIES.map((d) => button(`level-${d}`, t(`setup.${d}`), choices.level === d)).join('')}</div>`
          : `<div class="line">${button('hide', t(choices.hide ? 'stereo.hideOn' : 'stereo.hideOff'), choices.hide)}</div>`}
        <div class="line">${button('start', t('setup.start'), null, 'primary')}${resumable ? button('resume', `${t('stereo.resume')}<small>${resumable}</small>`) : ''}</div>
        ${reason ? note(reason) : ''}
        <div class="line">${button('settings', t('settings.title'))}</div>
      </div>`;
    const room = lobby ? `
      <div class="opts">
        <div class="line"><h1 class="z code">${esc(lobby.code)}</h1></div>
        <div class="line">${button('copy', copied ? (copied.ok ? `✓ ${t('online.copied')}` : t('online.copyFailed')) : `🔗 ${t('online.copy')}`)}</div>
        ${copied && !copied.ok ? `<div class="line"><span class="z caption link">${esc(copied.link)}</span></div>` : note(t('online.share'))}
        <div class="opts who">${lobby.names.map((n, i) => `<div class="z" style="--c:${COLOR_CHOICES[lobby!.colors[i]!]}">${esc(n)}</div>`).join('')}</div>
        ${caption(t('online.you'))}
        <input class="z" data-id="lobbyName"${tab} maxlength="14" autocomplete="off" spellcheck="false" style="--c:${COLOR_CHOICES[lobby.colors[lobby.seat]!]}" aria-label="${t('online.name')}" value="${esc(nameBox.value(lobby.names[lobby.seat]!))}">
        <div class="line swatches">${COLOR_CHOICES.map((c, i) => {
          const mine = lobby!.colors[lobby!.seat] === i;
          const taken = !mine && lobby!.colors.includes(i);
          return button(`mine${i}`, `<b class="sr">${taken ? t('color.taken', { color: t(`color.${i}`) }) : t(`color.${i}`)}</b>`, mine, 'swatch', `--c:${c}`, taken);
        }).join('')}</div>
        ${lobby.seat === 0 ? `<div class="line">${button('go', t('online.start'), null, 'primary')}</div>` : note(t('online.wait'))}
        ${notice ? note(notice, '#c8434f') : ''}
        <div class="line">${button('leaveRoom', t('online.leave'))}</div>
      </div>` : '';
    const running = `
      <div class="opts">
        ${note(t('online.running'))}
        <div class="line">${button('return', t('online.return'), null, 'primary')}</div>
        <div class="line">${button('abandon', t('menu.leave'), null, 'danger')}</div>
        ${note(t('online.keepTab'))}
      </div>`;
    const sure = `
      <div class="opts">
        ${note(t(`menu.leave.${role}`))}
        <div class="line">${button('stay', t('action.cancel'), null, 'primary')}</div>
        <div class="line">${button('leaveSure', t('menu.leaveSure'), null, 'danger')}</div>
      </div>`;
    const pages: Record<Page, string> = { setup, settings: options, lobby: room, running, sure };
    return `
      <i class="focus-dot"></i>
      <div class="stereo-logo">${logoSvg(t('app.title'), way * LOGO_SHIFT)}</div>
      ${beta() ? note(t('beta.note')) : ''}
      ${pages[page]}
      <i class="pointer" hidden></i>`;
  }

  function fit() {
    const room = view.clientWidth;
    if (!room) return; // the game is on screen
    const width = Math.floor(Math.min(Math.max(size, SIZE.min), SIZE.max, (room - 3 * GAP) / 2));
    root.style.setProperty('--w', `${width}px`);
    root.style.setProperty('--k', String(width / SIZE.usual));
  }

  function render() {
    const active = document.activeElement as HTMLElement | null;
    // Somebody else coming or going must not disturb a name being typed.
    if (page === 'lobby' && lobby && eyes[0]!.querySelector('[data-id="lobbyName"]')) {
      eyes.forEach((eye, side) => patch(eye, markup(side)));
      mark('focused', active && root.contains(active) ? active.dataset.id : undefined);
      fit();
      return pointer?.refresh();
    }
    const focused = active && root.contains(active) && active.dataset.id
      ? { id: active.dataset.id, side: eyes.findIndex((eye) => eye.contains(active)) } : null;
    eyes.forEach((eye, side) => (eye.innerHTML = markup(side)));
    if (focused) eyes[focused.side]?.querySelector<HTMLElement>(`[data-id="${focused.id}"]`)?.focus();
    fit();
    // The copies were rebuilt under a still pointer, so put its markers back.
    pointer?.refresh();
  }

  function press(id: string) {
    if (id === 'start') return actions.start();
    if (id === 'resume') return actions.resume();
    if (id === 'settings' || id === 'back') page = id === 'settings' ? 'settings' : 'setup';
    else if (id === 'enter') return void enter();
    else if (id === 'go') return void run(nameBox.send().then(() => actions.startOnline()));
    else if (id.startsWith('mine')) {
      const color = Number(id.slice(4));
      return void (lobby && lobby.colors[lobby.seat] !== color && change({ color }));
    }
    else if (id === 'copy') return void copy();
    else if (id === 'leaveRoom') { actions.leaveOnline(); page = 'setup'; lobby = null; notice = ''; }
    else if (id === 'return') return actions.returnToGame();
    else if (id === 'abandon') page = 'sure';
    else if (id === 'stay') page = 'running';
    else if (id === 'leaveSure') return actions.leaveOnline();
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
      const level = DIFFICULTIES.find((d: Difficulty) => `level-${d}` === id);
      if (level) choices.level = level;
    }
    render();
  }

  /** Waits for an online step, shows what went wrong, and draws again. */
  async function run(step: Promise<string | null>) {
    if (busy) return;
    busy = true;
    notice = '';
    const failed = await step.catch(() => t('error.offline'));
    busy = false;
    notice = failed ?? '';
    render();
  }
  const enter = () => run(actions.enter(choices.nickname, choices.code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()));
  async function copy() {
    if (!lobby) return;
    copied = null;
    const link = joinLink(location.href, lobby.code);
    copied = { ok: await actions.copyLink(lobby.code), link };
    render();
  }

  /** The control under an event, if any, and which copy it is in. */
  const target = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
  /** Mark a control in both copies, so the two eyes see the same thing. */
  const mark = (name: string, id: string | undefined) => {
    for (const el of root.querySelectorAll<HTMLElement>('[data-id]')) el.classList.toggle(name, el.dataset.id === id);
  };

  const pair = root.querySelector<HTMLElement>('.eyes')!;
  pair.addEventListener('click', (e) => {
    const el = target(e);
    if (el instanceof HTMLButtonElement) press(el.dataset.id!);
  });
  pair.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    const id = el.dataset.id!;
    if (id === 'myName') choices.nickname = el.value;
    else if (id === 'lobbyName') nameBox.type(el.value);
    else if (id === 'code') {
      choices.code = el.value;
      // The button changes between "Create" and "Join" without drawing the menu again, which would lose the cursor.
      for (const label of root.querySelectorAll('[data-id="enter"] > span')) label.textContent = t(choices.code.trim() ? 'online.join' : 'online.create');
    } else choices.names[Number(id.slice(4))] = el.value;
    for (const twin of root.querySelectorAll<HTMLInputElement>(`[data-id="${el.dataset.id}"]`)) {
      if (twin !== el) twin.value = el.value;
    }
  });
  pair.addEventListener('focusin', (e) => mark('focused', target(e)?.dataset.id));
  pair.addEventListener('focusout', (e) => {
    mark('focused', undefined);
    const el = e.target as HTMLInputElement;
    if (el.dataset.id !== 'lobbyName' || !lobby) return;
    void nameBox.send();
    nameBox.left();
    for (const box of root.querySelectorAll<HTMLInputElement>('[data-id="lobbyName"]')) box.value = nameBox.value(lobby.names[lobby.seat]!);
  });
  pair.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && target(e)?.dataset.id === 'lobbyName') target(e)!.blur();
  });

  pair.addEventListener('pointermove', (e) => mark('lit', target(e)?.dataset.id));
  pair.addEventListener('pointerleave', () => mark('lit', undefined));
  // After the line above, so a control is measured where hovering has raised it.
  pointer = attachPointer(pair);

  const control = (id: string) => root.querySelector<HTMLButtonElement>(`#${id}`)!;
  const resize = (by: number) => {
    // Start from the width on screen, which a narrow window may have made smaller.
    size = Math.min(SIZE.max, Math.max(SIZE.min, (eyes[0]!.offsetWidth || size) + by));
    try { localStorage.setItem(SIZE_KEY, String(size)); } catch { /* private browsing */ }
    fit();
  };
  control('smaller').onclick = () => resize(-SIZE.step);
  control('bigger').onclick = () => resize(SIZE.step);
  control('cross').onclick = () => {
    cross = !cross;
    root.classList.toggle('cross', cross);
    control('cross').classList.toggle('on', cross);
    control('cross').setAttribute('aria-pressed', String(cross));
    root.querySelector('#stereoHint')!.textContent = t(cross ? 'stereo.hintCross' : 'stereo.hint');
    render();
  };

  new ResizeObserver(fit).observe(view);

  return {
    show(progress, why = '') {
      resumable = progress;
      reason = why;
      page = 'setup';
      lobby = null;
      copied = null;
      pointer?.hide();
      render();
    },
    showSettings() {
      page = 'settings';
      render();
    },
    offer(progress) {
      if (progress === resumable) return;
      resumable = progress;
      render();
    },
    setOnline(available) {
      online = available;
      render();
    },
    prefill(joinCode) {
      choices.code = joinCode;
      render();
    },
    showLobby(next) {
      if (lobby?.code !== next.code) nameBox.reset();
      lobby = next;
      page = 'lobby';
      notice = '';
      render();
    },
    showRunning(seat) {
      role = seat;
      page = 'running';
      pointer?.hide();
      render();
    },
    say(text) {
      notice = text;
      render();
    },
  };
}
