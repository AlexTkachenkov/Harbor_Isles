/**
 * The game screen in side-by-side stereo: the ordinary screen twice, one copy per eye. The board is
 * drawn by two renderers with slightly different depth offsets; the controls are written once by
 * GameUI into the left copy and repeated in the right one, and pressing either copy works.
 */
import type { GameState } from '../../../engine/src/index.ts';
import type { Stage } from '../effects.ts';
import { fullButton } from '../fullscreen.ts';
import { t } from '../i18n/index.ts';
import { Renderer, type Highlights, type Spot } from '../render/renderer.ts';
import { createStage } from '../stage.ts';
import type { PairedBoard } from '../ui.ts';
import { illustrated } from '../visuals.ts';
import { createZoom, zoomButtons } from '../zoom.ts';
import { isDark, onAppearance } from '../appearance.ts';
import { createDock } from './dock.ts';
import { depthAt, dress, ground, undress } from './faces.ts';
import { seeded, twin } from './pair.ts';
import { fingerOf, touchOf, type Touch } from './duo-protocol.ts';
import { attachPointer } from './pointer.ts';

/** Copy widths in pixels. `beside`: the usual one where the buttons stand beside the pair (dock.ts), about 5 cm from eye to eye. */
const SIZE = { usual: 250, beside: 300, min: 160, max: 430, step: 20 };
const GAP = 12;
const SIZE_KEY = 'harbor-isles.stereo.size', BESIDE_KEY = 'harbor-isles.stereo.size.beside';
const ZOOM_KEY = 'harbor-isles.stereo.zoom';
/** How far a fully raised button stands out, in pixels between the copies at the usual size. */
const BUTTON_RISE = 1.4;
/** The parts GameUI writes, repeated in the right-hand copy. */
const COPIED = ['players', 'prompt', 'news', 'hand', 'actions', 'modal'];

export interface StereoGame extends PairedBoard {
  /** Call each time the game comes on screen: picks up the menu's size and eye settings. */
  show(): void;
  /* For two phones on one seat (duo.ts). */
  /** Size the copies this way instead of side by side. Null puts the usual sizing back. */
  setWidth(sizing: ((view: HTMLElement) => number) | null): void;
  /** Start both copies' effects from the same "random" numbers again. */
  reseed(seed: number): void;
  /** Zoom, and drag as a share of the board's width. */
  getLook(): { zoom: number; x: number; y: number };
  setLook(look: { zoom: number; x: number; y: number }): void;
  /** Called when the person zooms or drags. */
  onLook: (() => void) | null;
  /** Which side this phone is on: 0 left, 1 right. */
  side: 0 | 1;
  /** Called when the one finger on this phone's board comes, moves or goes (null). */
  onTouch: ((touch: Touch | null) => void) | null;
  /** The one finger on the other phone's board, so that it can pinch with one here. For `late` see zoom.ts. */
  setFar(touch: Touch | null, late: boolean): void;
  /** Whether a finger on each phone is pinching. */
  paired(): boolean;
  /** The other phone moves the board now, not one finger here. */
  led: boolean;
}

/** Rebuilds #game as two copies. `onTap` gets a tap on either board, in that canvas's own pixels. */
export function createStereoGame(game: HTMLElement, menu: HTMLElement, onTap: (x: number, y: number) => void): StereoGame {
  const find = (id: string) => document.getElementById(id)!;
  const left = document.createElement('div');
  left.className = 'eye';
  left.innerHTML = '<i class="focus-dot"></i>';
  left.append(find('players'), find('board'), find('panel'), find('modal'));
  left.querySelector('#board')!.insertAdjacentHTML('beforeend', zoomButtons());
  left.insertAdjacentHTML('beforeend', '<i class="pointer" hidden></i>');
  const right = left.cloneNode(true) as HTMLElement;
  right.setAttribute('aria-hidden', 'true');
  for (const button of right.querySelectorAll<HTMLButtonElement>('[data-zoom]')) button.tabIndex = -1;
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
      <button data-regular>${t('stereo.regular')}</button>
      ${fullButton()}
    </div>`;
  const pair = game.querySelector<HTMLElement>('.eyes')!;
  pair.append(left, right);
  const view = game.querySelector<HTMLElement>('.stereo-view')!;
  const dock = createDock(game);

  const within = <T extends HTMLElement>(eye: HTMLElement, id: string) => eye.querySelector<T>(`#${id}`)!;
  let cross = false;
  let renderers: Renderer[] = [];
  /** Which copy the last tap was on, so it is matched against that board. */
  let tapped = 0;
  const scale = () => left.offsetWidth / SIZE.usual;
  /** How far a fully raised point of a button moves in one copy, in pixels. */
  const buttonShift = (side: number) => (side ? -1 : 1) * (cross ? -0.5 : 0.5) * BUTTON_RISE * scale();
  let floor: ReturnType<typeof ground> | undefined;
  onAppearance(() => { floor = undefined; dressButtons(); });
  /** The illustrated look has low dotted buttons on dotted ground; the simple one the ordinary ones. */
  function dressButtons() {
    // Beside the pair there is one set for both eyes, so nothing in it can rise.
    const sets = dock.shown() ? [{ box: dock.grid, shift: 0 }]
      : eyes.map((eye, side) => ({ box: within(eye, 'actions'), shift: buttonShift(side) }));
    for (const { box, shift } of sets) {
      box.classList.toggle('dotted', illustrated());
      if (illustrated()) {
        floor ??= ground(isDark());
        box.style.backgroundImage = floor.image;
        box.style.backgroundSize = `${floor.width}px ${floor.height}px`;
      } else box.style.backgroundImage = '';
      for (const button of box.querySelectorAll('button')) {
        if (illustrated()) dress(button, shift, scale());
        else undress(button);
      }
    }
  }

  /** The zoom that was saved last: dragging leaves it alone, and saving takes time. */
  let kept = 0;
  /** Both boards are zoomed and dragged alike: only what is inside the two windows changes, not their size or place. */
  const zoom = createZoom({
    look(to, x, y) {
      for (const renderer of renderers) renderer.look(to, x, y);
      if (to === kept) return;
      kept = to;
      try { localStorage.setItem(ZOOM_KEY, String(to)); } catch { /* private browsing */ }
    },
    drag: () => renderers[0]?.drag ?? { x: 0, y: 0 },
    root: game,
    active: () => game.isConnected && !game.hidden,
    // The browser's own zoom would enlarge the two views and pull them apart.
    wholePage: true,
    moved: () => api.onLook?.(),
    touched: (finger) => api.onTouch?.(finger && touchOf(finger, api.side, boardWidth(), window.innerWidth)),
    led: () => api.led,
  });

  /** The menu owns the parallel or cross-eyed choice; the renderers need to know it. */
  function draw(state?: { s: GameState; highlights: Highlights; ghost: Spot | null }) {
    renderers.forEach((r) => state && r.update(state.s, state.highlights, state.ghost));
  }
  let last: { s: GameState; highlights: Highlights; ghost: Spot | null } | undefined;

  function setEyes(crossed: boolean) {
    cross = crossed;
    game.classList.toggle('cross', cross);
    const way = cross ? -0.5 : 0.5;
    const before = zoom.seen();
    // Fresh canvases, so the renderers of the old setting stop drawing into them.
    renderers = eyes.map((eye, side) => {
      const old = within<HTMLCanvasElement>(eye, 'canvas');
      const canvas = old.cloneNode() as HTMLCanvasElement;
      old.replaceWith(canvas);
      zoom.listen(canvas, (x, y) => {
        tapped = side;
        onTap(x, y);
      });
      const renderer = new Renderer(canvas, side ? -way : way);
      return renderer;
    });
    const button = game.querySelector<HTMLElement>('[data-cross]')!;
    button.classList.toggle('on', cross);
    button.setAttribute('aria-pressed', String(cross));
    game.querySelector('.hint')!.textContent = t(cross ? 'stereo.hintCross' : 'stereo.hint');
    draw(last);
    zoom.look(before.zoom, before.x, before.y);
    dressButtons();
  }

  /** The width picked for each place of the buttons, or 0: beside the pair there is room for wider copies. */
  const picked = { usual: 0, beside: 0 };
  const place = () => (dock.shown() ? 'beside' : 'usual');
  let sizing: ((view: HTMLElement) => number) | null = null;
  function fit() {
    const room = view.clientWidth;
    if (!room) return;
    const at = place();
    const width = Math.floor(sizing ? sizing(view) : Math.min(Math.max(picked[at] || SIZE[at], SIZE.min), SIZE.max, (room - 3 * GAP) / 2));
    game.style.setProperty('--w', `${width}px`);
    game.style.setProperty('--k', String(width / SIZE.usual));
  }
  new ResizeObserver(fit).observe(view);
  // The button pictures are made to measure, so remake them when the copies change size.
  const measure = new ResizeObserver(dressButtons);
  measure.observe(within(left, 'actions'));
  measure.observe(dock.grid);

  for (const button of game.querySelectorAll<HTMLButtonElement>('[data-size]')) {
    button.onclick = () => {
      const at = place();
      picked[at] = Math.min(SIZE.max, Math.max(SIZE.min, (left.offsetWidth || SIZE[at]) + Number(button.dataset.size) * SIZE.step));
      try { localStorage.setItem(at === 'beside' ? BESIDE_KEY : SIZE_KEY, String(picked[at])); } catch { /* private browsing */ }
      fit();
    };
  }
  // Pressing the menu's own button keeps one setting for both screens.
  game.querySelector<HTMLButtonElement>('[data-cross]')!.onclick = () => {
    menu.querySelector<HTMLButtonElement>('#cross')!.click();
    setEyes(menu.classList.contains('cross'));
  };

  // A long dialog or the news line scrolled in one copy scrolls in the other, or the eyes see two different things.
  for (const eye of eyes) {
    eye.addEventListener('scroll', (e) => {
      const from = e.target as HTMLElement;
      const sheets = eyes.map((other) => other.querySelector<HTMLElement>('.sheet'));
      if (from.classList.contains('sheet')) for (const sheet of sheets) if (sheet && sheet !== from) sheet.scrollTop = from.scrollTop;
      if (from.id === 'news') for (const other of eyes) if (other !== eye) within(other, 'news').scrollLeft = from.scrollLeft;
    }, true);
  }

  // GameUI listens to the left copy, so typing starts there whichever copy was pressed.
  right.addEventListener('focusin', (e) => {
    if (e.target instanceof HTMLInputElement) left.querySelector<HTMLInputElement>(`input[data-id="${e.target.dataset.id}"]`)?.focus();
  });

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
      return apart + (buttonShift(other) - buttonShift(side)) * depthAt(button, inX, inY, scale());
    }
    if (!(hit instanceof HTMLCanvasElement)) return undefined;
    return renderers[side]!.apart(y - (hit.getBoundingClientRect().top - eyes[side]!.getBoundingClientRect().top));
  });

  /** Both copies draw their effects from the same numbers (see pair.ts). */
  let streams = [seeded(Date.now())];
  const reseed = (seed: number) => { streams = eyes.map(() => seeded(seed)); };
  reseed(Date.now());
  const boardWidth = () => within<HTMLCanvasElement>(eyes[tapped]!, 'canvas').clientWidth || left.offsetWidth || SIZE.usual;

  const api: StereoGame = {
    onLook: null,
    side: 0,
    onTouch: null,
    setFar: (touch, late) => zoom.far(touch && fingerOf(touch, api.side, boardWidth(), window.innerWidth), late),
    paired: () => zoom.paired(),
    led: false,
    reseed,
    setWidth(next) {
      sizing = next;
      fit();
    },
    getLook() {
      const now = zoom.seen();
      return { zoom: now.zoom, x: now.x / boardWidth(), y: now.y / boardWidth() };
    },
    setLook: (to) => zoom.look(to.zoom, to.x * boardWidth(), to.y * boardWidth()),
    show() {
      try {
        picked.usual = Number(localStorage.getItem(SIZE_KEY));
        picked.beside = Number(localStorage.getItem(BESIDE_KEY));
      } catch { /* private browsing */ }
      dock.close();
      if (menu.classList.contains('cross') !== cross) setEyes(!cross);
      for (const eye of eyes) within(eye, 'fx').innerHTML = '';
      last = undefined;
      pointer.hide();
      fit();
      let kept = 1;
      try { kept = Number(localStorage.getItem(ZOOM_KEY)) || 1; } catch { /* private browsing */ }
      zoom.look(kept, 0, 0);
    },
    update(s, highlights, ghost) {
      last = { s, highlights, ghost };
      for (const id of COPIED) {
        const from = within(left, id), to = within(right, id);
        to.innerHTML = from.innerHTML;
        to.className = from.className;
        to.hidden = from.hidden;
        for (const button of to.querySelectorAll<HTMLElement>('button, input')) button.tabIndex = -1;
      }
      dock.update(within(left, 'actions'), !within(left, 'modal').hidden);
      draw(last);
      dressButtons();
      // The right copy was rebuilt, perhaps under a still pointer.
      pointer.refresh();
    },
    hit: (x, y) => renderers[tapped]!.hit(x, y),
    createStage(names, state): Stage {
      return twin(eyes.map((eye, side) =>
        // Looked up through `renderers` each time, since changing the eye setting replaces them.
        createStage(within(eye, 'fx'), follow(() => renderers[side]!), names, state, { root: eye, random: () => streams[side]!() })));
    },
  };
  return api;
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
