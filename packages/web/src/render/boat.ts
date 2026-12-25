/**
 * The harbor boat of the illustrated look: a round-bellied cargo boat with a low deck, a rail, a cabin,
 * one striped square sail, and a bowsprit with a small foresail. It floats: it bobs, the water hides
 * what dips under it, and waves leave the hull. This is B1 of mockups/boats-b.html.
 *
 * Shape and motion only, so it can be tested alone; renderer.ts draws it. Its points are places in the
 * world, which renderer.ts puts through the board camera: a boat looks different at the back of the
 * board and at the front, like the tile under it.
 * "Boat units" below are those of the mockup; SIZE turns them into board units.
 */

/** One flat shape, to be painted in the order given. */
export interface Shape {
  /** From the spot on the ground: x to the right, y towards the viewer, and the height, in board units. */
  points: [x: number, y: number, up: number][];
  fill?: string;
  stroke?: string;
  /** Of the stroke, in board units. */
  width?: number;
}

/** Board units in one boat unit. */
const SIZE = 0.4;
/** Which way the bow points, in radians: 0 is to the right. */
const TURN = 0.8;
/** How deep it sits, how far it rises and sinks, and how fast (radians a second). */
const SINK = 0.13, TRAVEL = 0.035, PACE = 2;

const HULL = '#7d5130', TRIM = '#4f331c', DECK = '#c99a62', DARK = '#5a3a20', CREAM = '#fbf3dc';
const EDGE = 'rgba(0,0,0,.4)';

type Vec = [number, number, number];
type Spot = [u: number, v: number];
const LIGHT: Vec = [-0.6, 0.55, 0.58];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const centroid = (p: Vec[]): Vec => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i]!, 0) / p.length) as Vec;
const shade = (hex: string, by: number) =>
  `rgb(${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * by))).join(',')})`;

/** The deck's outline, along the hull (u) and across it (v). */
const OUTLINE: Spot[] = [[0.92, 0], [0.66, 0.3], [0.2, 0.43], [-0.45, 0.4], [-0.82, 0.22], [-0.82, -0.22], [-0.45, -0.4], [0.2, -0.43], [0.66, -0.3]];
/** The same outline on the water, in board units from the boat's spot. */
export const HULL_LINE: [x: number, y: number][] = OUTLINE.map(([u, v]) =>
  [SIZE * (u * Math.cos(TURN) - v * Math.sin(TURN)), SIZE * (u * Math.sin(TURN) + v * Math.cos(TURN))]);
/** Heights: the deck, the hull's widest point, and how much lower than first drawn the rigging rides. */
const HIGH = 0.325, MID = 0.231, DROP = 0.095;

/** The outline moved outwards by the same distance all round, with its corners rounded off. */
function around(line: Spot[], by: number): Spot[] {
  const n = line.length;
  const area = line.reduce((s, p, i) => s + p[0] * line[(i + 1) % n]![1] - line[(i + 1) % n]![0] * p[1], 0);
  const normal = (a: Spot, b: Spot): Spot => {
    const du = b[0] - a[0], dv = b[1] - a[1], long = Math.hypot(du, dv) || 1, side = area > 0 ? 1 : -1;
    return [(side * dv) / long, (-side * du) / long];
  };
  let points = line.map((p, i): Spot => {
    const a = normal(line[(i + n - 1) % n]!, p), b = normal(p, line[(i + 1) % n]!);
    const k = by / Math.max(0.6, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
  for (let times = 0; times < 3; times++) points = points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length]!;
    return [0.25, 0.75].map((k): Spot => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
  });
  return points;
}

/** How many of the first boatShapes() are waves on the water: three rings going out and the foam at the hull. */
export const FOAM = 4;
/** How many of them change shape as the boat bobs: the waves, and the sides of the hull that go into the water. The rest only rises and sinks. */
export const WET = FOAM + OUTLINE.length;

/** How far the boat has risen above its middle height, in board units, and the most it ever does. */
export const boatRise = (time: number, phase = 0) => SIZE * TRAVEL * Math.sin(time * PACE + phase);
export const MOST_RISE = SIZE * TRAVEL;
/** The part of the boat that keeps its shape, at its middle height. */
export const boatBody = (colour: string, view: Vec) => boatShapes(0, colour, view).slice(WET);

/** The boat's shadow on the water. It stays put while the boat bobs. */
export function boatShadow(): Shape {
  return {
    points: Array.from({ length: 24 }, (_, i) => {
      const a = (i * Math.PI) / 12, r = 0.66 * SIZE;
      return [0.08 * SIZE + Math.cos(a) * r, 0.08 * SIZE + Math.sin(a) * r, 0];
    }),
    fill: 'rgba(0,0,0,.22)',
  };
}

/**
 * The boat at `time` seconds, in the harbor's colour. `phase` sets boats apart, so that they do not
 * all rise together. `view` points from the boat to the camera. Foam comes first, FOAM shapes of it: it
 * can never show through the boat, and renderer.ts lays the piers over it. `wet` leaves out all but the first WET.
 */
export function boatShapes(time: number, colour: string, view: Vec, phase = 0, wet = false): Shape[] {
  const shapes: Shape[] = [];
  const off = boatRise(time, phase) - SIZE * SINK;
  /** Boat coordinates to the world: x, y on the water and height, nothing below the water. */
  const at = (u: number, v: number, up: number): Vec => [
    SIZE * (u * Math.cos(TURN) - v * Math.sin(TURN)),
    SIZE * (u * Math.sin(TURN) + v * Math.cos(TURN)),
    Math.max(0, SIZE * up + off),
  ];
  const level = (up: number) => SIZE * up + off;
  /** The lapping surface where it meets the hull, a little different at every point. */
  const water = (i: number) => SIZE * 0.018 * (1 + Math.sin(time * 3.1 + i * 1.9 + phase));

  // Where each side of the hull goes under.
  const line = OUTLINE.map(([u, v], i) => {
    const w = water(i), f = Math.min(1, Math.max(0, (w - level(0)) / (level(MID) - level(0))));
    return { spot: [u * (0.8 + 0.18 * f), v * (0.45 + (1.02 - 0.45) * f)] as Spot, up: (w - off) / SIZE };
  });

  const surface = (water(0) - off) / SIZE;
  const ring = (by: number) => around(line.map((p) => p.spot), by).map(([u, v]) => at(u, v, surface));
  for (const third of [0, 1 / 3, 2 / 3]) {
    const k = (time * 0.4 + third) % 1;
    const alpha = 0.85 * (1 - k) * Math.min(1, k * 5);
    shapes.push({ points: ring(0.06 + 0.24 * k), stroke: `rgba(215,240,250,${alpha.toFixed(3)})`, width: 0.006 + 0.014 * (1 - k) });
  }
  shapes.push({ points: ring(0.055), fill: '#cdeaf7', stroke: 'rgba(255,255,255,.7)', width: 0.008 });

  /** A solid: faces turned away are dropped (unless `both`), the rest are lit and painted far to near. */
  const solid = (points: Vec[], sides: number[][], paint: string, inside = centroid(points), both = false) => {
    sides.map((ids) => {
      const pts = ids.map((i) => points[i]!);
      const a = sub(pts[1]!, pts[0]!), b = sub(pts.at(-1)!, pts[0]!);
      let n: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const mid = centroid(pts);
      if (dot(n, sub(mid, inside)) < 0) n = [-n[0], -n[1], -n[2]];
      const lit = 0.66 + 0.48 * Math.max(0, dot(n, LIGHT) / (Math.hypot(...n) || 1));
      return { pts, fill: shade(paint, lit), near: dot(mid, view), seen: both || dot(n, view) > 0 };
    }).filter((f) => f.seen).sort((a, b) => a.near - b.near)
      .forEach((f) => shapes.push({ points: f.pts, fill: f.fill, stroke: EDGE, width: 0.007 }));
  };
  /** A flat sheet seen from either side, lit from the viewer's side. */
  const sheet = (points: Vec[], paint: string) => {
    const a = sub(points[1]!, points[0]!), b = sub(points.at(-1)!, points[0]!);
    let n: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    if (dot(n, view) < 0) n = [-n[0], -n[1], -n[2]];
    solid(points, [points.map((_, i) => i)], paint, sub(centroid(points), n), true);
  };
  const BOX = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]];
  const box = (u0: number, u1: number, v: number, z0: number, z1: number, paint: string) => solid([
    at(u0, -v, z0), at(u1, -v, z0), at(u1, v, z0), at(u0, v, z0),
    at(u0, -v, z1), at(u1, -v, z1), at(u1, v, z1), at(u0, v, z1),
  ], BOX, paint);

  // The hull in two courses: out to the belly, then in again to the deck.
  const n = OUTLINE.length;
  const walls = OUTLINE.map((_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]);
  const belly = OUTLINE.map(([u, v]) => at(u * 0.98, v * 1.02, MID));
  const top = OUTLINE.map(([u, v]) => at(u, v, HIGH));
  solid([...line.map((p) => at(...p.spot, p.up)), ...belly], walls, HULL, at(0, 0, MID), true);
  if (wet) return shapes;
  solid([...belly, ...top], walls, TRIM, at(0, 0, MID), true);
  solid(top, [OUTLINE.map((_, i) => i)], DECK, at(0, 0, HIGH - 1));

  // The rail: the far half now, the near half once everything on deck is drawn.
  const edges = OUTLINE.map((a, i) => [a, OUTLINE[(i + 1) % n]!] as const);
  const depth = ([a, b]: readonly [Spot, Spot]) => dot(at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), view);
  const facing = ([a, b]: readonly [Spot, Spot]) => dot(at(b[1] - a[1], a[0] - b[0], 0), view);
  const rail = (near: boolean) => edges.filter((e) => facing(e) > 0 === near).sort((p, q) => depth(p) - depth(q))
    .forEach(([a, b]) => sheet([at(...a, HIGH), at(...b, HIGH), at(...b, HIGH + 0.09), at(...a, HIGH + 0.09)], TRIM));
  rail(false);

  // The cabin and its roof.
  box(-0.74, -0.42, 0.24, HIGH, 0.66 - DROP, TRIM);
  box(-0.78, -0.38, 0.28, 0.66 - DROP, 0.71 - DROP, colour);

  // Mast, yard, and a sail bellied forward in stripes.
  box(-0.025, 0.025, 0.025, HIGH, 1.5 - DROP, DARK);
  box(-0.025, 0.025, 0.54, 1.33 - DROP, 1.39 - DROP, DARK);
  const stripes = [colour, CREAM, colour, CREAM, colour];
  const bulge = (i: number) => 0.03 + 0.22 * Math.sin((Math.PI * i) / stripes.length);
  const across = (i: number) => -0.5 + i / stripes.length;
  const low = 0.72 - DROP, high = 1.33 - DROP;
  stripes
    .map((paint, i) => ({ paint, corners: [at(bulge(i), across(i), low), at(bulge(i + 1), across(i + 1), low), at(bulge(i + 1), across(i + 1), high), at(bulge(i), across(i), high)] }))
    .sort((a, b) => dot(centroid(a.corners), view) - dot(centroid(b.corners), view))
    .forEach(({ paint, corners }) => sheet(corners, paint));
  rail(true);

  // Bowsprit and foresail.
  const spar = (u: number, z: number, d: number) => [at(u, -d, z), at(u, d, z), at(u, d, z + 2 * d), at(u, -d, z + 2 * d)];
  solid([...spar(0.82, 0.46 - DROP, 0.028), ...spar(1.45, 0.72 - DROP, 0.02)],
    [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]], DARK);
  sheet([at(1.4, 0, 0.76 - DROP), at(0.5, 0, 1.08 - DROP), at(0.86, 0.05, 0.64 - DROP)], CREAM);
  return shapes;
}
