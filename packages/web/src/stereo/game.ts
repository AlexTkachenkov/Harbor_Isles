/**
 * The game screen in side-by-side stereo: the ordinary screen twice, one copy per eye. The board is
 * drawn by two renderers with slightly different depth offsets; the controls are written once by
 * GameUI into the left copy and repeated in the right one, and pressing either copy works.
 */
import type { GameState } from '../../../engine/src/index.ts';
import type { Stage } from '../effects.ts';
import { t } from '../i18n/index.ts';
import { Renderer, type Highlights, type Spot } from '../render/renderer.ts';
import { createStage } from '../stage.ts';
import type { PairedBoard } from '../ui.ts';
import { DESIGNS, type Design } from './designs.ts';
import { depthAt, dress } from './faces.ts';
import { seeded, twin } from './pair.ts';
import { attachPointer } from './pointer.ts';

const SIZE = { usual: 250, min: 160, max: 430, step: 20 };
const GAP = 12;
const SIZE_KEY = 'harbor-isles.stereo.size';
const DESIGN_KEY = 'harbor-isles.stereo.designs';
/** How much further a fully raised button stands out, in pixels between the copies at the usual size. */
const BUTTON_RISE = 9;
/** The parts GameUI writes, repeated in the right-hand copy. */
const COPIED = ['players', 'prompt', 'hand', 'actions', 'modal'];

export interface StereoGame extends PairedBoard {
  /** Call each time the game comes on screen: picks up the menu's size and eye settings. */
  show(): void;
}

/** Rebuilds #game as two copies. `onTap` gets a tap on either board, in that canvas's own pixels. */
export function createStereoGame(game: HTMLElement, menu: HTMLElement, onTap: (x: number, y: number) => void): StereoGame {
  const find = (id: string) => document.getElementById(id)!;
  const left = document.createElement('div');
  left.className = 'eye';
  left.innerHTML = '<i class="focus-dot"></i>';
  left.append(find('players'), find('board'), find('panel'), find('modal'));
  left.insertAdjacentHTML('beforeend', '<i class="pointer" hidden></i>');
  const right = left.cloneNode(true) as HTMLElement;
  right.setAttribute('aria-hidden', 'true');
  left.dataset.side = '0';
  right.dataset.side = '1';
  const eyes = [left, right];

  game.classList.add('stereo');
  game.innerHTML = `
    <div class="stereo-view"><div class="eyes"></div></div>
    <div class="stereo-bar">
      <span class="hint"></span>
      <button data-size="-1">− ${t('stereo.smaller')}</button>
      <button data-size="1">+ ${t('stereo.bigger')}</button>
      <button data-cross>${t('stereo.cross')}</button>
      ${(['buttons', 'spots'] as const).map((what) => `
        <span class="designs" role="group" aria-label="${t(`stereo.${what}`)}">${t(`stereo.${what}`)}
          ${DESIGNS.map((id) => `<button data-${what}="${id}">${t(`stereo.design.${id}`)}</button>`).join('')}
        </span>`).join('')}
    </div>`;
  const pair = game.querySelector<HTMLElement>('.eyes')!;
  pair.append(left, right);
  const view = game.querySelector<HTMLElement>('.stereo-view')!;

  const within = <T extends HTMLElement>(eye: HTMLElement, id: string) => eye.querySelector<T>(`#${id}`)!;
  let cross = false;
  let renderers: Renderer[] = [];
  /** Which copy the last tap was on, so it is matched against that board. */
  let tapped = 0;
  /** The shapes being compared. */
  const designs: { buttons: Design; spots: Design } = { buttons: 'current', spots: 'current' };
  try { Object.assign(designs, JSON.parse(localStorage.getItem(DESIGN_KEY) ?? '{}')); } catch { /* keep the current ones */ }

  /** How far a fully raised point of a button moves in one copy, in pixels. */
  const buttonShift = (side: number) => (side ? -1 : 1) * (cross ? -0.5 : 0.5) * BUTTON_RISE * (left.offsetWidth / SIZE.usual);
  function dressButtons() {
    eyes.forEach((eye, side) => {
      for (const button of eye.querySelectorAll<HTMLButtonElement>('#actions button')) dress(button, designs.buttons, buttonShift(side));
    });
  }

  /** The menu owns the parallel or cross-eyed choice; the renderers need to know it. */
  function draw(state?: { s: GameState; highlights: Highlights; ghost: Spot | null }) {
    renderers.forEach((r) => state && r.update(state.s, state.highlights, state.ghost));
  }
  let last: { s: GameState; highlights: Highlights; ghost: Spot | null } | undefined;

  function setEyes(crossed: boolean) {
    cross = crossed;
    game.classList.toggle('cross', cross);
    const way = cross ? -0.5 : 0.5;
    // Fresh canvases, so the renderers of the old setting stop drawing into them.
    renderers = eyes.map((eye, side) => {
      const old = within<HTMLCanvasElement>(eye, 'canvas');
      const canvas = old.cloneNode() as HTMLCanvasElement;
      old.replaceWith(canvas);
      canvas.addEventListener('pointerdown', (e) => {
        const box = canvas.getBoundingClientRect();
        tapped = side;
        onTap(e.clientX - box.left, e.clientY - box.top);
      });
      const renderer = new Renderer(canvas, side ? -way : way);
      renderer.spotStyle = designs.spots;
      return renderer;
    });
    const button = game.querySelector<HTMLElement>('[data-cross]')!;
    button.classList.toggle('on', cross);
    button.setAttribute('aria-pressed', String(cross));
    game.querySelector('.hint')!.textContent = t(cross ? 'stereo.hintCross' : 'stereo.hint');
    draw(last);
    dressButtons();
  }

  let size = SIZE.usual;
  function fit() {
    const room = view.clientWidth;
    if (!room) return;
    const width = Math.floor(Math.min(Math.max(size, SIZE.min), SIZE.max, (room - 3 * GAP) / 2));
    game.style.setProperty('--w', `${width}px`);
    game.style.setProperty('--k', String(width / SIZE.usual));
  }
  new ResizeObserver(fit).observe(view);
  // The button pictures are made to measure, so remake them when the copies change size.
  new ResizeObserver(dressButtons).observe(within(left, 'actions'));

  function showDesigns() {
    for (const what of ['buttons', 'spots'] as const) {
      for (const button of game.querySelectorAll<HTMLButtonElement>(`[data-${what}]`)) {
        const on = button.dataset[what] === designs[what];
        button.classList.toggle('on', on);
        button.setAttribute('aria-pressed', String(on));
      }
    }
  }
  for (const what of ['buttons', 'spots'] as const) {
    for (const button of game.querySelectorAll<HTMLButtonElement>(`[data-${what}]`)) {
      button.onclick = () => {
        designs[what] = button.dataset[what] as Design;
        try { localStorage.setItem(DESIGN_KEY, JSON.stringify(designs)); } catch { /* private browsing */ }
        showDesigns();
        for (const renderer of renderers) {
          renderer.spotStyle = designs.spots;
          renderer.redraw();
        }
        dressButtons();
      };
    }
  }

  for (const button of game.querySelectorAll<HTMLButtonElement>('[data-size]')) {
    button.onclick = () => {
      size = Math.min(SIZE.max, Math.max(SIZE.min, (left.offsetWidth || size) + Number(button.dataset.size) * SIZE.step));
      try { localStorage.setItem(SIZE_KEY, String(size)); } catch { /* private browsing */ }
      fit();
    };
  }
  // Pressing the menu's own button keeps one setting for both screens.
  game.querySelector<HTMLButtonElement>('[data-cross]')!.onclick = () => {
    menu.querySelector<HTMLButtonElement>('#cross')!.click();
    setEyes(menu.classList.contains('cross'));
  };

  // A long dialog scrolled in one copy scrolls in the other, or the eyes see two different things.
  for (const eye of eyes) {
    eye.addEventListener('scroll', (e) => {
      const from = e.target as HTMLElement;
      const sheets = eyes.map((other) => other.querySelector<HTMLElement>('.sheet'));
      if (from.classList.contains('sheet')) for (const sheet of sheets) if (sheet && sheet !== from) sheet.scrollTop = from.scrollTop;
    }, true);
  }

  showDesigns();
  setEyes(menu.classList.contains('cross'));
  // The board's depth is drawn inside the canvas, so the pointer has to ask the renderer about it.
  const pointer = attachPointer(pair, (hit, side, other, x, y) => {
    // Over a shaped button the pointer rides on its surface.
    const button = hit.closest<HTMLButtonElement>('button.dressed');
    if (button) {
      const from = button.getBoundingClientRect(), box = eyes[side]!.getBoundingClientRect();
      const inX = x - (from.left - box.left), inY = y - (from.top - box.top);
      const twinOf = eyes[other]!.querySelectorAll('#actions button')[[...eyes[side]!.querySelectorAll('#actions button')].indexOf(button)]!;
      const apart = twinOf.getBoundingClientRect().left - eyes[other]!.getBoundingClientRect().left - (from.left - box.left);
      return apart + (buttonShift(other) - buttonShift(side)) * depthAt(designs.buttons, button, inX, inY);
    }
    if (!(hit instanceof HTMLCanvasElement)) return undefined;
    return renderers[side]!.apart(y - (hit.getBoundingClientRect().top - eyes[side]!.getBoundingClientRect().top));
  });

  return {
    show() {
      try { size = Number(localStorage.getItem(SIZE_KEY)) || SIZE.usual; } catch { /* private browsing */ }
      if (menu.classList.contains('cross') !== cross) setEyes(!cross);
      for (const eye of eyes) within(eye, 'fx').innerHTML = '';
      last = undefined;
      pointer.hide();
      fit();
    },
    update(s, highlights, ghost) {
      last = { s, highlights, ghost };
      for (const id of COPIED) {
        const from = within(left, id), to = within(right, id);
        to.innerHTML = from.innerHTML;
        to.className = from.className;
        to.hidden = from.hidden;
        for (const button of to.querySelectorAll('button')) button.tabIndex = -1;
      }
      draw(last);
      dressButtons();
      // The right copy was rebuilt, perhaps under a still pointer.
      pointer.refresh();
    },
    hit: (x, y) => renderers[tapped]!.hit(x, y),
    createStage(names, state): Stage {
      const seed = Date.now();
      return twin(eyes.map((eye, side) =>
        // Looked up through `renderers` each time, since changing the eye setting replaces them.
        createStage(within(eye, 'fx'), follow(() => renderers[side]!), names, state, { root: eye, random: seeded(seed) })));
    },
  };
}

/** A stand-in that always forwards to the renderer in use now. */
function follow(current: () => Renderer): Renderer {
  return new Proxy({} as Renderer, {
    get(_, key) {
      const renderer = current();
      const value = Reflect.get(renderer, key) as unknown;
      return typeof value === 'function' ? value.bind(renderer) : value;
    },
  });
}
