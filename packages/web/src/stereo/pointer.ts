/**
 * The mouse pointer in side-by-side stereo: one drawn marker per copy, so both eyes see one
 * pointer. Call attachPointer() on any .eyes element holding two .eye copies, each with an
 * <i class="pointer" hidden></i> as its last child and otherwise the same elements in the same
 * order. The chosen style is shared by every attached screen and kept between visits.
 * Looks are in stereo.css, under .eyes[data-pointer].
 */

/** Pointer styles to compare, in the order of their number keys. */
export const POINTER_STYLES = ['circle', 'flicker', 'system', 'arrow'] as const;
export type PointerStyle = (typeof POINTER_STYLES)[number];
/** Style, plus the colour and size used to imitate the system's own pointer. */
export interface PointerSettings { style: PointerStyle; color: string; size: number }

/**
 * For screens where depth isn't in the DOM, such as a canvas: how far right of its place in the
 * hovered copy the same point sits in copy `other`, in CSS pixels. (x, y) is measured from the
 * hovered copy's corner. Return undefined to measure the element under the pointer instead.
 */
export type Disparity = (hit: Element, side: number, other: number, x: number, y: number) => number | undefined;

export interface AttachedPointer {
  /** Put the markers back after the copies were redrawn under a still pointer. */
  refresh(): void;
  /** Forget the pointer, for when the screen comes on again. */
  hide(): void;
}

const KEY = 'harbor-isles.stereo.pointer';
const settings: PointerSettings = { style: 'circle', color: '#22b14c', size: 1 };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* keep the usual ones */ }

/** An arrow filled with the given colour, about the size of a desktop pointer at 1x. */
const arrowImage = (color: string) => `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 13 19"><path d="M1 1v15.2l3.6-3.4 2.4 5.6 2.6-1.1-2.4-5.5h4.8z" fill="${color}" stroke="black" stroke-width="1.2" stroke-linejoin="round"/></svg>`)}")`;

const listeners: ((settings: Readonly<PointerSettings>) => void)[] = [];
/** Redraw of each attached screen; returns false when that screen isn't showing. */
const screens: (() => boolean)[] = [];

/** Call `listener` now and after every change. */
export function onPointerChange(listener: (settings: Readonly<PointerSettings>) => void) {
  listeners.push(listener);
  listener(settings);
}

export function setPointer(change: Partial<PointerSettings>) {
  Object.assign(settings, change);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private browsing */ }
  for (const redraw of screens) redraw();
  for (const listener of listeners) listener(settings);
}

/** Number keys switch too, so the eyes and the mouse can stay where they are while comparing. */
function onKey(e: KeyboardEvent) {
  const style = POINTER_STYLES[Number(e.key) - 1];
  if (!style || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
  if (screens.map((redraw) => redraw()).some(Boolean)) setPointer({ style });
}

export function attachPointer(pair: HTMLElement, disparity?: Disparity): AttachedPointer {
  const eyes = () => [...pair.querySelectorAll<HTMLElement>('.eye')];
  const marker = (eye: HTMLElement) => eye.querySelector<HTMLElement>('.pointer')!;
  const showing = () => pair.getClientRects().length > 0;
  /** Where the mouse pointer is, while it is over the pair. */
  let at: { x: number; y: number } | null = null;
  let frame = 0;
  let last = 0;
  let held = 0;
  let turn = 0;

  /** Draw the marker in both copies, on the same spot of the same thing. */
  function point(hit: Element | null) {
    const copies = eyes();
    const side = copies.findIndex((eye) => !!hit && eye.contains(hit));
    const on = at !== null && side >= 0;
    pair.classList.toggle('pointing', on);
    for (const eye of copies) {
      marker(eye).hidden = !on;
      marker(eye).style.visibility = '';
    }
    if (!on) return;
    // Imitating the system pointer: the real one stays on its side, the imitation goes in the other.
    if (settings.style === 'system') marker(copies[side]!).hidden = true;
    if (settings.style === 'flicker' && !frame) frame = requestAnimationFrame(flicker);
    const eye = copies[side]!;
    const under = hit!.closest('[data-id]') ?? hit!;
    // Both copies have the same elements in the same order; -1 means the bare panel.
    const index = [...eye.querySelectorAll('*')].indexOf(under);
    const box = eye.getBoundingClientRect();
    const inBox = under.getBoundingClientRect().left - box.left;
    const x = at!.x - box.left;
    const y = at!.y - box.top;
    copies.forEach((other, i) => {
      // How much further left or right the same thing sits in this copy: its depth.
      const shift = i === side ? 0 : disparity?.(hit!, side, i, x, y)
        ?? (index < 0 ? 0 : other.querySelectorAll('*')[index]!.getBoundingClientRect().left - other.getBoundingClientRect().left - inBox);
      marker(other).style.left = `${x - other.clientLeft + shift}px`;
      marker(other).style.top = `${y - other.clientTop}px`;
    });
  }

  /** Show one copy's marker at a time, swapping 60 times a second (or once a frame on slower screens). */
  function flicker(now: number) {
    frame = 0;
    if (settings.style !== 'flicker' || !showing() || !pair.classList.contains('pointing')) return;
    const perSwap = Math.max(1, Math.round(1000 / 60 / Math.max(1, now - last)));
    last = now;
    if (++held >= perSwap) {
      held = 0;
      turn ^= 1;
    }
    eyes().forEach((eye, i) => (marker(eye).style.visibility = i === turn ? '' : 'hidden'));
    frame = requestAnimationFrame(flicker);
  }

  function refresh() {
    pair.dataset.pointer = settings.style;
    pair.style.setProperty('--pointer-image', arrowImage(settings.color));
    pair.style.setProperty('--pointer-size', String(settings.size));
    if (at) point(document.elementFromPoint(at.x, at.y));
  }

  pair.addEventListener('pointermove', (e) => {
    at = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY };
    point(e.target as Element);
  });
  pair.addEventListener('pointerleave', () => {
    at = null;
    point(null);
  });
  if (!screens.length) document.addEventListener('keydown', onKey);
  screens.push(() => {
    refresh();
    return showing();
  });
  refresh();

  return {
    refresh,
    hide() {
      at = null;
      pair.classList.remove('pointing');
    },
  };
}
