/**
 * The number token of the illustrated look: a flat chit of light wood with a small rounded edge.
 * This is B3 of the number coin mockups (docs/drafts/number-coins/), in the colours of its option A.
 *
 * Shape only, so it can be tested alone; renderer.ts draws it through the board camera. It is a stack of
 * round discs, painted from the bottom up, which gives a smooth edge with very few shapes.
 * Sizes are in board units, where a tile's side is 1, and heights are counted from the ground under it.
 */
import { houseDepth } from './house.ts';
import { tone } from './tiles/scene.ts';

export const COIN_RADIUS = 0.31;
/** The colour of the wood, which the flat top has exactly. */
export const WOOD = '#f8d79c';
/** The upright wall, the height of the curve above it, and how far the curve comes in, as a share of the radius. */
const WALL = 0.014, ROUND = 0.02, IN = 0.075;
const SLICES = 7;
/** How high its top lies above the ground. */
export const COIN_TOP = WALL + ROUND;

/**
 * How far this height of the coin stands out from its foot in stereo, less what the camera itself adds for it.
 * It follows the rule of the tiles and houses. Any more, and the number seems to float above the wood.
 */
export const coinDepth = (up: number) => houseDepth(up, COIN_TOP) - up * 0.5;

export interface Disc {
  radius: number;
  height: number;
  /** One colour, or colours from its left side (0) to its right side (1). */
  fill: string | [at: number, colour: string][];
  edge?: string;
}

/**
 * How bright the edge is beside the flat top, which is 1. It is never brighter: a lit edge made the top look dark.
 * `lean` is how far up its surface leans (0 is the wall, a quarter turn the top), `right` how far it faces right (-1 to 1).
 */
function brightness(lean: number, right: number): number {
  const low = right > 0 ? 0.84 - 0.16 * right : 0.84 - 0.06 * right;
  return low + (1 - low) * Math.sin(lean);
}

/** The wood where its surface leans `lean` up, from the left round the front to the right. */
const around = (lean: number): [number, string][] => [180, 135, 90, 45, 0].map((degrees) => {
  const right = Math.cos((degrees * Math.PI) / 180);
  return [(1 + right) / 2, tone(WOOD, brightness(lean, right))];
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
