/**
 * The number token of the illustrated look: a flat chit of light wood with a small rounded edge.
 * This is B3 of the number coin mockups (docs/drafts/number-coins/).
 *
 * Shape only, so it can be tested alone; renderer.ts draws it through the board camera. It is a stack of
 * round discs, painted from the bottom up, which gives a smooth edge with very few shapes.
 * Sizes are in board units, where a tile's side is 1, and heights are counted from the ground under it.
 */
import { tone } from './tiles/scene.ts';

export const COIN_RADIUS = 0.31;
/** The colour of the wood, which the flat top has exactly. */
export const WOOD = '#e3bd82';
/** The upright wall, the height of the curve above it, and how far the curve comes in, as a share of the radius. */
const WALL = 0.014, ROUND = 0.02, IN = 0.075;
const SLICES = 7;
/** How high its top lies above the ground. */
export const COIN_TOP = WALL + ROUND;

export interface Disc {
  radius: number;
  height: number;
  /** One colour, or colours from its left side (0) to its right side (1). */
  fill: string | [at: number, colour: string][];
  edge?: string;
}

const LIGHT = [-0.6, 0.55, 0.58] as const;
const brightness = (x: number, y: number, up: number) => 0.66 + 0.48 * Math.max(0, x * LIGHT[0] + y * LIGHT[1] + up * LIGHT[2]);

/** The wood where its surface leans `lean` up (0 is the wall, a quarter turn the top), from the left round the front to the right. */
const around = (lean: number): [number, string][] => [180, 135, 90, 45, 0].map((degrees) => {
  const a = (degrees * Math.PI) / 180;
  const lit = brightness(Math.cos(lean) * Math.cos(a), Math.cos(lean) * Math.sin(a), Math.sin(lean));
  return [(1 + Math.cos(a)) / 2, tone(WOOD, lit / brightness(0, 0, 1))];
});

/** The discs of the token, in the order to paint them. */
export const COIN: readonly Disc[] = [
  { radius: COIN_RADIUS, height: 0, fill: around(0), edge: 'rgba(90,55,20,.55)' },
  ...Array.from({ length: SLICES }, (_, i): Disc => {
    const lean = (i / SLICES) * (Math.PI / 2);
    return {
      radius: COIN_RADIUS * (1 - IN * (1 - Math.cos(lean))),
      height: WALL + ROUND * Math.sin(lean),
      fill: around(lean + Math.PI / 4 / SLICES),
    };
  }),
  { radius: COIN_RADIUS * (1 - IN), height: COIN_TOP, fill: WOOD },
];
