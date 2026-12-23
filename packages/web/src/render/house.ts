/**
 * The floating house that marks a place for a settlement in the illustrated look: a
 * small gabled house in three dimensions that hovers and bobs.
 * It is seen from lower than
 * the board is (see README, "Mockup viewing angle"), in parallel projection, so every one looks alike. Shape and depth only, so it can be
 * tested alone; renderer.ts draws it. Sizes are in board units, where a tile's side is 1.
 */

type Vec = [x: number, y: number, height: number];

/** How big the house is and how it floats. Named one by one, so that settings can offer them later. */
export interface Hover {
  /** Scales the house, its roof, its shadow and its ring together. */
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

export const HOVER: Hover = { size: 0.7, height: 0.2, travel: 0.054, speed: 0.14, opacity: 0.64 };

/** At size 1: half its length and width, and its wall and ridge heights. Then how far it is turned. */
const HALF_LONG = 0.19, HALF_WIDE = 0.14, WALL = 0.19, RIDGE = 0.27, TURN = 0.6;
/** How much the ground under the house is foreshortened: seen from about 27 degrees above it. */
const SEEN = 0.5;
/** Towards the viewer and towards the light, for hiding far faces and shading the rest. */
const VIEW: Vec = [0, 1, SEEN];
const LIGHT: Vec = [-0.6, 0.55, 0.58];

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

export interface Face {
  /** Corners around the face, measured from the spot, with the floor at height 0. */
  points: Vec[];
  /** What to multiply the player's colour by. */
  light: number;
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const middle = (points: Vec[]): Vec =>
  [0, 1, 2].map((i) => points.reduce((sum, p) => sum + p[i]!, 0) / points.length) as Vec;

/** The faces that can be seen, the farthest first. */
export function houseFaces(size = HOVER.size): Face[] {
  const at = (long: number, wide: number, height: number): Vec => [
    long * Math.cos(TURN) - wide * Math.sin(TURN), long * Math.sin(TURN) + wide * Math.cos(TURN), height,
  ];
  const l = HALF_LONG * size, w = HALF_WIDE * size, wall = WALL * size, ridge = RIDGE * size;
  const corners = [
    at(-l, -w, 0), at(l, -w, 0), at(l, w, 0), at(-l, w, 0),
    at(-l, -w, wall), at(l, -w, wall), at(l, w, wall), at(-l, w, wall),
    at(-l, 0, ridge), at(l, 0, ridge),
  ];
  const walls = [[0, 1, 5, 4], [3, 2, 6, 7], [1, 2, 6, 9, 5], [0, 3, 7, 8, 4]];
  const roof = [[4, 5, 9, 8], [7, 6, 9, 8]];
  const inside: Vec = [0, 0, 0.16 * size];
  return [...walls, ...roof].flatMap((ids, n) => {
    const points = ids.map((i) => corners[i]!);
    const u = minus(points[1]!, points[0]!), v = minus(points.at(-1)!, points[0]!);
    let out: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const centre = middle(points);
    if (dot(out, minus(centre, inside)) < 0) out = [-out[0], -out[1], -out[2]];
    if (dot(out, VIEW) <= 0) return [];
    const lit = 0.72 + 0.4 * Math.max(0, dot(out, LIGHT) / Math.hypot(...out));
    return [{ points, light: lit * (n < walls.length ? 1 : 0.73), near: dot(centre, VIEW) }];
  }).sort((a, b) => a.near - b.near);
}

/** A '#rrggbb' colour made darker or lighter. */
export function tint(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.min(255, Math.round(v * by));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
