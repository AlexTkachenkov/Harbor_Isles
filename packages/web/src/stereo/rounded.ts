/**
 * The shape of the rounded button: a height over its face, 0 on the board and 1 fully raised. Flat
 * on top, curving down only near the edges. No page or canvas here, so it can be tested alone.
 */

/** How far in from the sides the button curves down, in pixels at the usual size of the pair. */
export const EDGE = 13;

/** Height at (u, v), both 0 to 1 across a button's face. */
export type Rise = (u: number, v: number) => number;

/** The shape of a button this many pixels wide and tall, curving within `edge` of its sides. */
export function rounded(width: number, height: number, edge: number): Rise {
  const curve = (from: number, within: number) => 1 - (1 - Math.min(1, from / within)) ** 2;
  // Buttons are low, so the top and bottom curve over less, and leave a flat band between them.
  const low = Math.min(height / 2, 0.6 * edge);
  return (u, v) => curve(Math.min(u, 1 - u) * width, edge) * curve(Math.min(v, 1 - v) * height, low);
}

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
