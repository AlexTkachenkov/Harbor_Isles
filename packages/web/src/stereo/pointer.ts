/**
 * The mouse pointer in side-by-side stereo: a white circle in each copy, so both eyes see one
 * pointer. Call attachPointer() on any .eyes element holding two .eye copies, each with an
 * <i class="pointer" hidden></i> as its last child and otherwise the same elements in the same
 * order. Its look is .pointer in stereo.css.
 */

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

export function attachPointer(pair: HTMLElement, disparity?: Disparity): AttachedPointer {
  const eyes = () => [...pair.querySelectorAll<HTMLElement>('.eye')];
  const marker = (eye: HTMLElement) => eye.querySelector<HTMLElement>('.pointer')!;
  /** Where the mouse pointer is, while it is over the pair. */
  let at: { x: number; y: number } | null = null;

  /** Draw the marker in both copies, on the same spot of the same thing. */
  function point(hit: Element | null) {
    const copies = eyes();
    const side = copies.findIndex((eye) => !!hit && eye.contains(hit));
    const on = at !== null && side >= 0;
    pair.classList.toggle('pointing', on);
    for (const eye of copies) marker(eye).hidden = !on;
    if (!on) return;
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

  pair.addEventListener('pointermove', (e) => {
    at = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY };
    point(e.target as Element);
  });
  pair.addEventListener('pointerleave', () => {
    at = null;
    point(null);
  });

  return {
    refresh() {
      if (at) point(document.elementFromPoint(at.x, at.y));
    },
    hide() {
      at = null;
      pair.classList.remove('pointing');
    },
  };
}
