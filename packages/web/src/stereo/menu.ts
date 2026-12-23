/**
 * The main menu in side-by-side stereo: the same menu drawn twice, one copy per eye, with each
 * part moved sideways by a few pixels according to how near it should look. Looking "through" the
 * screen merges the two into one menu with depth. Both copies are real controls and stay in step.
 */
import { DIFFICULTIES, type Difficulty } from '../../../ai/src/index.ts';
import { t } from '../i18n/index.ts';
import { logoSvg } from '../render/logo.ts';
import { COLOR_CHOICES } from '../theme.ts';
import { attachPointer, onPointerChange, POINTER_STYLES, setPointer, type AttachedPointer, type PointerStyle } from './pointer.ts';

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
        ${POINTER_STYLES.map((id) => `<button data-style="${id}">${t(`stereo.pointer.${id}`)}</button>`).join('')}
        <span class="imitate"><input type="color" id="pointerColor" aria-label="${t('stereo.pointerColor')}">
          <input type="range" id="pointerSize" min="0.8" max="3" step="0.1" aria-label="${t('stereo.pointerSize')}"></span>
      </span>
    </div>`;
  const view = root.querySelector<HTMLElement>('.stereo-view')!;
  const eyes = [...root.querySelectorAll<HTMLElement>('.eye')];
  let resumable = false;
  let cross = false;
  let arrows: AttachedPointer | null = null;
  let size = SIZE.usual;
  try { size = Number(localStorage.getItem(SIZE_KEY)) || SIZE.usual; } catch { /* private browsing */ }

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
    // The copies were rebuilt under a still pointer, so put its markers back.
    arrows?.refresh();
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

  pair.addEventListener('pointermove', (e) => mark('lit', target(e)?.dataset.id));
  pair.addEventListener('pointerleave', () => mark('lit', undefined));
  // After the line above, so a control is measured where hovering has raised it.
  arrows = attachPointer(pair);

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

  const styleButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-style]')];
  for (const button of styleButtons) button.onclick = () => setPointer({ style: button.dataset.style as PointerStyle });
  const color = root.querySelector<HTMLInputElement>('#pointerColor')!;
  const scale = root.querySelector<HTMLInputElement>('#pointerSize')!;
  color.oninput = () => setPointer({ color: color.value });
  scale.oninput = () => setPointer({ size: Number(scale.value) });
  onPointerChange((pointer) => {
    for (const button of styleButtons) {
      const on = button.dataset.style === pointer.style;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    color.value = pointer.color;
    scale.value = String(pointer.size);
    root.querySelector<HTMLElement>('.imitate')!.hidden = pointer.style !== 'system';
  });

  new ResizeObserver(fit).observe(view);

  return {
    /** Call each time the menu comes on screen. */
    show(canResume: boolean) {
      resumable = canResume;
      arrows?.hide();
      render();
    },
  };
}
