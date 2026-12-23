/**
 * The shapes to compare for buttons and spot markers. A button's shape is a height over its face:
 * 0 on the board, 1 fully raised, below 0 sunk. No page or canvas here, so it can be tested alone.
 */
import type { SpotStyle } from '../render/renderer.ts';

export type Design = SpotStyle;
export const DESIGNS: readonly Design[] = ['current', 'rounded', 'trapezoid', 'dish', 'floating'];

/** Where the sloped sides of the trapezoid end, as a share of the width and of the height. */
export const BEVEL = { x: 0.12, y: 0.24 };

/** Height at (u, v), both 0 to 1 across the face. Every shape meets the board at its edges. */
export function height(design: Design, u: number, v: number): number {
  const x = 2 * u - 1, y = 2 * v - 1;
  switch (design) {
    case 'rounded': return (1 - x * x) * (1 - y ** 4);
    case 'dish': return -(1 - x * x) * (1 - y ** 4);
    case 'trapezoid': return Math.max(0, Math.min(1, Math.min(u, 1 - u) / BEVEL.x, Math.min(v, 1 - v) / BEVEL.y));
    // The plate stays flat; only its label is raised, which the drawing does itself.
    default: return 0;
  }
}

/**
 * One copy of a shaped face is the flat one with each point moved sideways by `shift` times its
 * height. This is the way back: which flat x lands on `x`, so the picture has no gaps.
 */
export function flatX(design: Design, x: number, v: number, width: number, shift: number): number {
  let from = x;
  // Steep sides close in on the answer slowly, so go on until it stops moving.
  for (let i = 0; i < 30; i++) {
    const next = x - shift * height(design, Math.min(1, Math.max(0, from / width)), v);
    const moved = Math.abs(next - from);
    from = next;
    if (moved < 0.01) break;
  }
  return from;
}
