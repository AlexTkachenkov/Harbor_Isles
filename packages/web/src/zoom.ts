/**
 * Zooming and moving the board, the same in the regular display and in stereo: the + and − buttons, the
 * wheel, two fingers, dragging, and the + − 0 keys. What is shown is the camera's business (render/camera.ts).
 */
import { t } from './i18n/index.ts';

const ZOOM = { max: 8, step: 1.4 };
/** A press that moves further than this is a drag, not a tap. */
const DRAG = 8;

interface Place { x: number; y: number }
/** A finger on a board: its place there, from the middle of that canvas, and on the screen. */
export interface Finger extends Place { screen: Place }

export interface ZoomOptions {
  /** Show the board like this: 1 is the whole board, and the drag is in pixels. */
  look(zoom: number, x: number, y: number): void;
  /** How far the board is dragged now, which its edges limit. */
  drag(): Place;
  /** Holds the buttons made by `zoomButtons`. */
  root: ParentNode;
  /** Whether the board is there to be zoomed. */
  active(): boolean;
  /** Take the browser's own zoom keys and gestures too, anywhere on the page. */
  wholePage?: boolean;
  /** The person zoomed or dragged. */
  moved?(): void;
  /** The one finger on the board here came, moved or went (null). With two here there is none to tell of. */
  touched?(finger: Finger | null): void;
  /** Whether another screen moves the board now, so that one finger here must not. */
  led?(): boolean;
}

export interface Zoom {
  look(zoom: number, x: number, y: number): void;
  /**
   * A finger on another screen that shows this board, as if it lay beside this one. Null once it is lifted. `late`
   * tells that it moved before that screen knew that the finger here had gone, so it still belongs to their pinch.
   */
  far(finger: Finger | null, late?: boolean): void;
  /** Whether that finger and the only one here are pinching. */
  paired(): boolean;
  /** Where the board is now. */
  seen(): { zoom: number } & Place;
  /**
   * Follow the mouse and fingers on this canvas. `onTap` gets a press that was no drag, in the canvas's own pixels.
   * Canvases listened to by one zoom show the same board, so two fingers pinch it wherever each of them is.
   */
  listen(canvas: HTMLCanvasElement, onTap: (x: number, y: number) => void): void;
}

export const zoomButtons = () => `<div class="zoom">
  <button data-zoom="-1" aria-label="${t('zoom.out')}">−</button>
  <button data-zoom="1" aria-label="${t('zoom.in')}">+</button></div>`;

/** A trackpad pinch arrives as small wheel steps with Ctrl held, so those count for more. */
const wheelZoom = (e: WheelEvent) =>
  Math.exp(e.ctrlKey ? -Math.max(-25, Math.min(25, e.deltaY)) * 0.01 : -e.deltaY * 0.0015);

export function createZoom({ look: show, drag, root, active, wholePage = false, moved, touched, led }: ZoomOptions): Zoom {
  let zoom = 1;
  /** The fingers on all the canvases, and the press or drag that they make. */
  const fingers = new Map<number, Finger>();
  /** The finger on another screen. */
  let away: Finger | null = null;
  /** Where the finger here was that pinched with it, for its late moves. */
  let gone: Finger | null = null;
  let start: (Place & { from: Place }) | null = null;
  let dragged = false;
  const buttons = () => root.querySelectorAll<HTMLButtonElement>('[data-zoom]');

  function look(to: number, x: number, y: number) {
    zoom = Math.min(ZOOM.max, Math.max(1, to));
    show(zoom, x, y);
    for (const button of buttons()) button.disabled = button.dataset.zoom === '1' ? zoom >= ZOOM.max : zoom <= 1;
  }
  /** Zoom by a factor, keeping what is at (px, py), measured from the window's middle, in place. */
  function zoomBy(factor: number, px = 0, py = 0) {
    const to = Math.min(ZOOM.max, Math.max(1, zoom * factor));
    const k = to / zoom, { x, y } = drag();
    look(to, px - (px - x) * k, py - (py - y) * k);
    moved?.();
  }

  /** The only finger on this screen, if there is just one. */
  const single = () => (fingers.size === 1 ? [...fingers.values()][0]! : null);
  /** Take up the drag from here, after something else moved the board. */
  function restart() {
    const finger = single();
    if (finger) start = { ...finger, from: drag() };
  }
  /** One of two fingers moved. */
  function pinch(before: Finger, now: Finger, other: Finger) {
    // How far apart they are is counted on the screen, as each may be on its own copy of the board. The zoom
    // is around the middle of the two spots they point at, which is the same spot in both copies.
    const was = Math.hypot(before.screen.x - other.screen.x, before.screen.y - other.screen.y);
    const is = Math.hypot(now.screen.x - other.screen.x, now.screen.y - other.screen.y);
    if (was > 0) zoomBy(is / was, (now.x + other.x) / 2, (now.y + other.y) / 2);
  }

  for (const button of buttons()) button.onclick = () => zoomBy(ZOOM.step ** Number(button.dataset.zoom));
  document.addEventListener('keydown', (e) => {
    if (!active() || e.altKey || e.target instanceof HTMLInputElement) return;
    if (!wholePage && (e.ctrlKey || e.metaKey)) return;
    if (!['+', '=', '-', '0'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === '0') {
      look(1, 0, 0);
      moved?.();
    } else zoomBy(e.key === '-' ? 1 / ZOOM.step : ZOOM.step);
  });
  if (wholePage) {
    window.addEventListener('wheel', (e) => {
      if (!active() || !e.ctrlKey || e.defaultPrevented) return;
      e.preventDefault();
      zoomBy(wheelZoom(e));
    }, { passive: false });
  }

  return {
    look(to, x, y) {
      look(to, x, y);
      if (dragged) restart();
    },
    far(finger, late = false) {
      const before = away, here = single();
      away = finger;
      if (!finger || !late) gone = null;
      if (finger && before && gone) return pinch(before, finger, gone);
      if (!here) return;
      if (!finger) return restart();
      dragged = true;
      if (before) pinch(before, finger, here);
    },
    paired: () => !!away && fingers.size === 1,
    seen: () => ({ zoom, ...drag() }),
    /** A tap picks a spot, a drag moves the zoomed board, two fingers or the wheel zoom it. */
    listen(canvas, onTap) {
      const at = (e: MouseEvent): Finger => {
        const box = canvas.getBoundingClientRect();
        return {
          x: e.clientX - box.left - canvas.clientWidth / 2, y: e.clientY - box.top - canvas.clientHeight / 2,
          screen: { x: e.clientX, y: e.clientY },
        };
      };
      canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
        // The first finger down: any other here was lost, as when its canvas was replaced under it.
        if (e.isPrimary) fingers.clear();
        gone = null;
        fingers.set(e.pointerId, at(e));
        dragged = fingers.size > 1 || !!away;
        if (fingers.size === 1) start = { ...at(e), from: drag() };
        touched?.(single());
      });
      canvas.addEventListener('pointermove', (e) => {
        const before = fingers.get(e.pointerId);
        if (!before || !start) return;
        const now = at(e);
        const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
        fingers.set(e.pointerId, now);
        if (!other) touched?.(now);
        if (other ?? away) return pinch(before, now, (other ?? away)!);
        if (led?.()) {
          dragged = true;
          return restart();
        }
        if (!dragged && Math.hypot(now.x - start.x, now.y - start.y) < DRAG) return;
        dragged = true;
        if (zoom > 1) {
          look(zoom, start.from.x + now.x - start.x, start.from.y + now.y - start.y);
          moved?.();
        }
      });
      const lift = (e: PointerEvent, tap: boolean) => {
        const last = single();
        if (!fingers.delete(e.pointerId)) return;
        if (away) gone = last;
        touched?.(single());
        if (fingers.size) return restart();
        if (tap && !dragged && !led?.() && start) onTap(start.x + canvas.clientWidth / 2, start.y + canvas.clientHeight / 2);
        start = null;
      };
      canvas.addEventListener('pointerup', (e) => lift(e, true));
      canvas.addEventListener('pointercancel', (e) => lift(e, false));
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const { x, y } = at(e);
        zoomBy(wheelZoom(e), x, y);
      }, { passive: false });
    },
  };
}
