/**
 * The main menu in side-by-side stereo: the same menu drawn twice, one copy per eye, with each
 * part moved sideways by a few pixels according to how near it should look. Looking "through" the
 * screen merges the two into one menu with depth. Both copies are real controls and stay in step.
 */
import { DIFFICULTIES, type Difficulty } from '../../../ai/src/index.ts';
import { t } from '../i18n/index.ts';
import { logoSvg } from '../render/logo.ts';
import { COLOR_CHOICES } from '../theme.ts';

export interface Choices {
  solo: boolean;
  players: number;
  color: number;
  level: Difficulty;
  hide: boolean;
  names: string[];
}
export interface MenuActions {
  start(): void;
  resume(): void;
}

/** Sideways movement of the logo's parts per depth step, in the logo's own units. */
const LOGO_SHIFT = 1.4;
/** Width of one copy in pixels. Wider than this default and most eyes struggle to merge them. */
const SIZE = { usual: 250, min: 160, max: 430, step: 20 };
const GAP = 12;
const SIZE_KEY = 'harbor-isles.stereo.size';
/** Pointer styles to compare, in the order of their number keys. */
const STYLES = ['circle', 'flicker', 'system', 'arrow'] as const;
type Style = (typeof STYLES)[number];
/** How a pointer is kept: its style, and the colour and size used to imitate the system's. */
const POINTER_KEY = 'harbor-isles.stereo.pointer';
/** An arrow filled with the given colour, about the size of a desktop pointer at 1x. */
const arrowImage = (color: string) => `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 13 19"><path d="M1 1v15.2l3.6-3.4 2.4 5.6 2.6-1.1-2.4-5.5h4.8z" fill="${color}" stroke="black" stroke-width="1.2" stroke-linejoin="round"/></svg>`)}")`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createMenu(root: HTMLElement, choices: Choices, actions: MenuActions) {
  root.classList.add('stereo');
  root.innerHTML = `
    <div class="stereo-view"><div class="eyes"><div class="eye" data-side="0"></div><div class="eye" data-side="1" aria-hidden="true"></div></div></div>
    <div class="stereo-bar">
      <span id="stereoHint">${t('stereo.hint')}</span>
      <button id="smaller">− ${t('stereo.smaller')}</button>
      <button id="bigger">+ ${t('stereo.bigger')}</button>
      <button id="cross" aria-pressed="false">${t('stereo.cross')}</button>
      <span class="styles" role="group" aria-label="${t('stereo.pointer')}">${t('stereo.pointer')}
        ${STYLES.map((id) => `<button data-style="${id}">${t(`stereo.pointer.${id}`)}</button>`).join('')}
        <span class="imitate"><input type="color" id="pointerColor" aria-label="${t('stereo.pointerColor')}">
          <input type="range" id="pointerSize" min="0.8" max="3" step="0.1" aria-label="${t('stereo.pointerSize')}"></span>
      </span>
    </div>`;
  const view = root.querySelector<HTMLElement>('.stereo-view')!;
  const eyes = [...root.querySelectorAll<HTMLElement>('.eye')];
  let resumable = false;
  let cross = false;
  /** Where the mouse pointer is, while it is over the menu. */
  let at: { x: number; y: number } | null = null;
  let size = SIZE.usual;
  try { size = Number(localStorage.getItem(SIZE_KEY)) || SIZE.usual; } catch { /* private browsing */ }
  const pointer: { style: Style; color: string; size: number } = { style: 'circle', color: '#22b14c', size: 1 };
  try { Object.assign(pointer, JSON.parse(localStorage.getItem(POINTER_KEY) ?? '{}')); } catch { /* keep the usual one */ }

  /** One copy of the menu. `side` is 0 for the left one. */
  function markup(side: number): string {
    // Nearer things move inwards for eyes looking through the screen, outwards for crossed eyes.
    const way = (side ? -1 : 1) * (cross ? -1 : 1);
    const tab = side ? ' tabindex="-1"' : '';
    const button = (id: string, text: string, on: boolean | null = null, extra = '', style = '') =>
      `<button class="z ${on ? 'on' : ''} ${extra}" data-id="${id}"${tab}${on === null ? '' : ` aria-pressed="${on}"`} style="${style}"><span class="z">${text}</span></button>`;
    const fields = Array.from({ length: choices.solo ? 1 : choices.players }, (_, i) =>
      `<input class="z" data-id="name${i}"${tab} maxlength="14" autocomplete="off" spellcheck="false" style="--c:${COLOR_CHOICES[choices.solo ? choices.color : i]}" aria-label="${t('stereo.name', { n: i + 1 })}" value="${esc(choices.names[i] ?? '')}">`).join('');
    return `
      <i class="focus-dot"></i>
      <div class="stereo-logo">${logoSvg(t('app.title'), way * LOGO_SHIFT)}</div>
      <div class="opts">
        <div class="pair">${button('modeAi', t('setup.mode.ai'), choices.solo)}${button('modeShared', t('setup.mode.shared'), !choices.solo)}</div>
        <div class="line"><span class="z caption">${t('setup.players')}</span>${[2, 3, 4].map((n) => button(`players${n}`, String(n), choices.players === n)).join('')}</div>
        <div class="${choices.solo ? '' : 'pair'}">${fields}</div>
        ${choices.solo
          ? `<div class="line swatches">${COLOR_CHOICES.map((c, i) =>
              button(`color${i}`, `<b class="sr">${t(`color.${i}`)}</b>`, choices.color === i, 'swatch', `--c:${c}`)).join('')}</div>
             <div class="line">${DIFFICULTIES.map((d) => button(`level-${d}`, t(`setup.${d}`), choices.level === d)).join('')}</div>`
          : `<div class="line">${button('hide', t(choices.hide ? 'stereo.hideOn' : 'stereo.hideOff'), choices.hide)}</div>`}
        <div class="line">${button('start', t('setup.start'), null, 'primary')}${resumable ? button('resume', t('stereo.resume')) : ''}</div>
      </div>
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
    const focused = active && root.contains(active) && active.dataset.id
      ? { id: active.dataset.id, side: eyes.findIndex((eye) => eye.contains(active)) } : null;
    eyes.forEach((eye, side) => (eye.innerHTML = markup(side)));
    if (focused) eyes[focused.side]?.querySelector<HTMLElement>(`[data-id="${focused.id}"]`)?.focus();
    fit();
    // The copies were rebuilt under a still pointer, so put its arrows back.
    if (at) point(document.elementFromPoint(at.x, at.y));
  }

  function press(id: string) {
    if (id === 'start') return actions.start();
    if (id === 'resume') return actions.resume();
    if (id === 'modeAi') choices.solo = true;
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
    choices.names[Number(el.dataset.id!.slice(4))] = el.value;
    for (const twin of root.querySelectorAll<HTMLInputElement>(`[data-id="${el.dataset.id}"]`)) {
      if (twin !== el) twin.value = el.value;
    }
  });
  pair.addEventListener('focusin', (e) => mark('focused', target(e)?.dataset.id));
  pair.addEventListener('focusout', () => mark('focused', undefined));

  /**
   * Draw the same arrow in both copies, on the same spot of the same thing, so the two eyes see one
   * pointer. The system's own pointer is hidden meanwhile: it would only match in shape by luck.
   */
  function point(hit: Element | null) {
    const side = eyes.findIndex((eye) => !!hit && eye.contains(hit));
    const on = at !== null && side >= 0;
    pair.classList.toggle('pointing', on);
    for (const arrow of root.querySelectorAll<HTMLElement>('.pointer')) {
      arrow.hidden = !on;
      arrow.style.visibility = '';
    }
    if (!on) return;
    // Imitating the system pointer: the real one stays on its side, the imitation goes in the other.
    if (pointer.style === 'system') eyes[side]!.querySelector<HTMLElement>('.pointer')!.hidden = true;
    if (pointer.style === 'flicker' && !frame) frame = requestAnimationFrame(flicker);
    const eye = eyes[side]!;
    const under = hit!.closest('[data-id]') ?? hit!;
    // Both copies have the same elements in the same order; -1 means the bare panel.
    const index = [...eye.querySelectorAll('*')].indexOf(under);
    const box = eye.getBoundingClientRect();
    const inBox = under.getBoundingClientRect().left - box.left;
    for (const other of eyes) {
      // How much further left or right the same thing sits in this copy: its depth.
      const shift = index < 0 ? 0 : other.querySelectorAll('*')[index]!.getBoundingClientRect().left - other.getBoundingClientRect().left - inBox;
      const arrow = other.querySelector<HTMLElement>('.pointer')!;
      arrow.style.left = `${at!.x - box.left - other.clientLeft + shift}px`;
      arrow.style.top = `${at!.y - box.top - other.clientTop}px`;
    }
  }

  let frame = 0;
  let last = 0;
  let held = 0;
  let turn = 0;
  /** Show one copy's pointer at a time, swapping 60 times a second (or once a frame on slower screens). */
  function flicker(now: number) {
    frame = 0;
    if (pointer.style !== 'flicker' || root.hidden || !pair.classList.contains('pointing')) return;
    const perSwap = Math.max(1, Math.round(1000 / 60 / Math.max(1, now - last)));
    last = now;
    if (++held >= perSwap) {
      held = 0;
      turn ^= 1;
    }
    eyes.forEach((eye, i) => (eye.querySelector<HTMLElement>('.pointer')!.style.visibility = i === turn ? '' : 'hidden'));
    frame = requestAnimationFrame(flicker);
  }

  function usePointer(change: Partial<typeof pointer> = {}) {
    Object.assign(pointer, change);
    root.dataset.pointer = pointer.style;
    root.style.setProperty('--pointer-image', arrowImage(pointer.color));
    root.style.setProperty('--pointer-size', String(pointer.size));
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-style]')) {
      const on = button.dataset.style === pointer.style;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    try { localStorage.setItem(POINTER_KEY, JSON.stringify(pointer)); } catch { /* private browsing */ }
    if (at) point(document.elementFromPoint(at.x, at.y));
  }

  pair.addEventListener('pointermove', (e) => {
    mark('lit', target(e)?.dataset.id);
    at = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY };
    point(e.target as Element);
  });
  pair.addEventListener('pointerleave', () => {
    mark('lit', undefined);
    at = null;
    point(null);
  });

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

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-style]')) {
    button.onclick = () => usePointer({ style: button.dataset.style as Style });
  }
  // Number keys switch too, so the eyes and the mouse can stay where they are while comparing.
  document.addEventListener('keydown', (e) => {
    const style = STYLES[Number(e.key) - 1];
    if (style && !root.hidden && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) usePointer({ style });
  });
  const color = root.querySelector<HTMLInputElement>('#pointerColor')!;
  const scale = root.querySelector<HTMLInputElement>('#pointerSize')!;
  color.value = pointer.color;
  scale.value = String(pointer.size);
  color.oninput = () => usePointer({ color: color.value });
  scale.oninput = () => usePointer({ size: Number(scale.value) });
  usePointer();

  new ResizeObserver(fit).observe(view);

  return {
    /** Call each time the menu comes on screen. */
    show(canResume: boolean) {
      resumable = canResume;
      at = null;
      pair.classList.remove('pointing');
      render();
    },
  };
}
