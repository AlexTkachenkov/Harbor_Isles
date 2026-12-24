/**
 * The piers of the illustrated look: two separate, narrow ones of oak planks on short poles, each running
 * straight from its corner of the coast to the harbor's boat. This is "Short" of docs/drafts/piers/.
 *
 * Shape only, so it can be tested alone; renderer.ts draws it before the land, so that land in front of a pier hides it.
 * A pier ends where it meets the hull, so its length follows from how the boat lies there. Sizes are in board units.
 */
import { HULL_LINE, type Shape } from './boat.ts';

type Vec = [x: number, y: number, up: number];
type Flat = [x: number, y: number];

const PLANKS = ['#c0915a', '#a97c49'], POLE = '#80582f', EDGE = 'rgba(0,0,0,.35)', SHADE = 'rgba(10,40,60,.22)';
const LIGHT: Vec = [-0.6, 0.55, 0.58];
/** The deck: how wide, the room each plank takes along it, and the heights of its underside and top. */
const WIDE = 0.085, STEP = 0.052, LOW = 0.058, HIGH = 0.08;
/** The poles: half their thickness, how high they reach, and where they stand along the pier. */
const THICK = 0.013, TOP = 0.098, POLES = [0.12, 0.55, 0.96];
/** Room left between the pier and the hull. */
const GAP = 0.018;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const centroid = (p: Vec[]): Vec => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i]!, 0) / p.length) as Vec;
const shade = (hex: string, by: number) =>
  `rgb(${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * by))).join(',')})`;

/** How far a place, counted from the boat's spot, is from the boat's hull: 0 inside it. */
export function clearance([x, y]: Flat): number {
  let near = Infinity, inside = true;
  HULL_LINE.forEach((a, i) => {
    const b = HULL_LINE[(i + 1) % HULL_LINE.length]!, dx = b[0] - a[0], dy = b[1] - a[1];
    if (dx * (y - a[1]) - dy * (x - a[0]) < 0) inside = false;
    const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    near = Math.min(near, Math.hypot(x - a[0] - dx * k, y - a[1] - dy * k));
  });
  return inside ? 0 : near;
}

export interface Pier {
  /** The middle of its deck at the coast and at the boat, counted from the boat's spot. */
  from: Flat;
  to: Flat;
  /** Along the coast, and out to sea. */
  side: Flat;
  out: Flat;
}

/** The two piers of the harbor on the coast from a to b, whose boat lies at `spot`. */
export function piers(a: Flat, b: Flat, spot: Flat): [Pier, Pier] {
  const middle: Flat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const far = Math.hypot(spot[0] - middle[0], spot[1] - middle[1]);
  const out: Flat = [(spot[0] - middle[0]) / far, (spot[1] - middle[1]) / far], side: Flat = [a[0] - b[0], a[1] - b[1]];
  /** `u` along the coast and `v` out to sea, counted from the boat. */
  const at = (u: number, v: number): Flat => [side[0] * u + out[0] * (v - far), side[1] * u + out[1] * (v - far)];
  return [1, -1].map((hand): Pier => {
    const from = at(hand * 0.47, 0.07), aim = at(hand * 0.12, 0.72);
    const long = Math.hypot(aim[0] - from[0], aim[1] - from[1]);
    const along: Flat = [(aim[0] - from[0]) / long, (aim[1] - from[1]) / long];
    let to = from;
    for (let d = 0; d <= long; d += 0.002) {
      const p: Flat = [from[0] + along[0] * d, from[1] + along[1] * d];
      if ([-1, 0, 1].some((o) => clearance([p[0] - along[1] * o * WIDE / 2, p[1] + along[0] * o * WIDE / 2]) < GAP)) break;
      to = p;
    }
    return { from, to, side, out };
  }) as [Pier, Pier];
}

/** Both piers, to be painted in this order. Places, also the `eye`, are counted from the boat's spot. */
export function pierShapes(a: Flat, b: Flat, spot: Flat, eye: Vec): Shape[] {
  const shadows: Shape[] = [], faces: { shape: Shape; near: number }[] = [];
  /** An upright block: its footprint, going round, from one height to another. */
  const block = (foot: Flat[], low: number, high: number, paint: string) => {
    const n = foot.length, points: Vec[] = [low, high].flatMap((up) => foot.map(([x, y]): Vec => [x, y, up]));
    const inside = centroid(points);
    for (const ids of [...foot.map((_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]), foot.map((_, i) => i + n)]) {
      const pts = ids.map((i) => points[i]!), mid = centroid(pts);
      const p = sub(pts[1]!, pts[0]!), q = sub(pts.at(-1)!, pts[0]!);
      let normal: Vec = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      if (dot(normal, sub(mid, inside)) < 0) normal = [-normal[0], -normal[1], -normal[2]];
      const seen = sub(eye, mid);
      if (dot(normal, seen) <= 0) continue;
      const lit = 0.66 + 0.48 * Math.max(0, dot(normal, LIGHT) / (Math.hypot(...normal) || 1));
      faces.push({ shape: { points: pts, fill: shade(paint, lit), stroke: EDGE, width: 0.007 }, near: -Math.hypot(...seen) });
    }
  };
  for (const { from, to, side, out } of piers(a, b, spot)) {
    const dx = to[0] - from[0], dy = to[1] - from[1], long = Math.hypot(dx, dy), n = Math.max(1, Math.round(long / STEP));
    /** A share of the way along the pier, and how far to one side of its middle. */
    const at = (k: number, o: number): Flat => [from[0] + dx * k - (dy / long) * o, from[1] + dy * k + (dx / long) * o];
    for (let i = 0; i < n; i++) {
      const k = (i + 0.06) / n, l = (i + 0.94) / n;
      const foot = [at(k, WIDE / 2), at(l, WIDE / 2), at(l, -WIDE / 2), at(k, -WIDE / 2)];
      shadows.push({ points: foot.map(([x, y]) => [x + 0.035, y + 0.03, 0]), fill: SHADE });
      block(foot, LOW, HIGH, PLANKS[i % 2]!);
    }
    for (const k of POLES) for (const hand of [-1, 1]) {
      const [x, y] = at(k, hand * (WIDE / 2 + THICK));
      const corner = (u: number, v: number): Flat => [x + (side[0] * u + out[0] * v) * THICK, y + (side[1] * u + out[1] * v) * THICK];
      block([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], 0, TOP, POLE);
    }
  }
  return [...shadows, ...faces.sort((p, q) => p.near - q.near).map((f) => f.shape)];
}
