/**
 * The shapes of the stereo game's buttons and spot markers. A button's shape is a height over its
 * face: 0 on the board, 1 fully raised. No page or canvas here, so it can be tested alone.
 */
import type { SpotStyle } from '../render/renderer.ts';

/** The spot markers still being compared. */
export const SPOT_DESIGNS: readonly SpotStyle[] = ['current', 'rounded', 'trapezoid', 'dish', 'floating'];

/** Height at (u, v), both 0 to 1 across a button's face. */
export type Rise = (u: number, v: number) => number;

/** A rounded button: highest in the middle, meeting the board at its edges. */
export const rounded: Rise = (u, v) => {
  const x = 2 * u - 1, y = 2 * v - 1;
  return (1 - x * x) * (1 - y ** 4);
};

/**
 * One copy of a shaped face is the flat one with each point moved sideways by `shift` times its
 * height. This is the way back: which flat x lands on `x`, so the picture has no gaps.
 */
export function flatX(rise: Rise, x: number, v: number, width: number, shift: number): number {
  let from = x;
  // Steep sides close in on the answer slowly, so go on until it stops moving.
  for (let i = 0; i < 30; i++) {
    const next = x - shift * rise(Math.min(1, Math.max(0, from / width)), v);
    const moved = Math.abs(next - from);
    from = next;
    if (moved < 0.01) break;
  }
  return from;
}
