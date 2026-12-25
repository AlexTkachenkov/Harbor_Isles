/**
 * How the floating houses that mark places for a settlement in the illustrated look hover and bob, and how
 * they are seen. The house itself is the settlement that gets built (settlement.ts), seen from lower than the
 * board is (see README, "Mockup viewing angle") and in parallel projection, so that every one looks alike.
 * Numbers only, so they can be tested alone; renderer.ts draws it. Sizes are in board units, where a tile's side is 1.
 */

type Vec = [x: number, y: number, height: number];

/** How big the house is and how it floats. Named one by one, so that settings can offer them later. */
export interface Hover {
  /** Scales the house, its shadow and its ring together. */
  size: number;
  /** The height its floor floats at, halfway through a bob. */
  height: number;
  /** How far it rises above and sinks below that height. */
  travel: number;
  /** Bobs in a second. */
  speed: number;
  /** How solid it is: 0 is invisible, 1 hides the board behind it. */
  opacity: number;
}

export const HOVER: Hover = { size: 0.7, height: 0.2, travel: 0.027, speed: 0.14, opacity: 0.64 };

/** How much the ground under the house is foreshortened: seen from about 27 degrees above it. */
const SEEN = 0.5;
/** How high it floats at this time in milliseconds. */
export const lift = (time: number, { height, travel, speed }: Hover = HOVER) =>
  height + travel * Math.sin((time / 1000) * speed * 2 * Math.PI);

/** A point of the house, from its spot on the ground, to [right, down] on screen, in board units. */
export const seen = ([dx, dy, up]: Vec): [number, number] => [dx, dy * SEEN - up];

/**
 * How far out of the board a point at this height stands in stereo. Less than its true height, and
 * everything above the floor of the house much less again, so the roof barely pops.
 */
export const houseDepth = (height: number, floor: number) =>
  0.4 * (height <= floor ? height : floor + (height - floor) * 0.3);

/** A '#rrggbb' colour made darker or lighter. */
export function tint(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.min(255, Math.round(v * by));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
