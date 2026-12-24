/**
 * The sheep of the illustrated look: a woolly block body on woolly-kneed legs, with a plain skin head.
 * Picked in the grassland mockup (`docs/drafts/angle-56deg/`), where it is one of five on a pasture.
 *
 * Shape only, so it can be tested alone; tiles/pasture.ts stands it on the meadow, which land.ts paints
 * through the board's own camera, so one near the camera is seen from another side and height than one far
 * off. Sizes are as in tiles/scene.ts, where a tile's side is 1.
 */
import { tint } from './house.ts';

export type Vec = [x: number, y: number, up: number];

const LIGHT: Vec = [-0.6, 0.55, 0.58];
const WOOL = '#f6f6f2', KNEE = '#e9e9e2', SKIN = '#d9c5ab', LEG = '#bfae97';

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const centroid = (p: Vec[]): Vec => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i]!, 0) / p.length) as Vec;

/** One face of a block: its corners from the sheep's spot, its outward direction, middle and colour. */
export interface Face { points: Vec[]; fill: string; normal: Vec; middle: Vec }

/**
 * Every outward face of a sheep (the undersides are never seen), whichever way it is seen from. It faces
 * along the ground's x, turned by `turn` about the vertical; `size` 1 has a body 0.32 long. The head hangs
 * lower by `nod`, in sheep units, as when grazing.
 */
export function sheepBody(size: number, turn: number, nod: number): Face[] {
  const all: Face[] = [];
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const at = (u: number, v: number, up: number): Vec => [size * (u * cos - v * sin), size * (u * sin + v * cos), size * up];
  /** A block: its middle (u, v), its half length and half width, and from z0 up to z1. */
  const block = (u: number, v: number, hu: number, hv: number, z0: number, z1: number, paint: string) => {
    const corners = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]] as const;
    const low = corners.map(([a, b]) => at(u + a, v + b, z0)), high = corners.map(([a, b]) => at(u + a, v + b, z1));
    const inside = at(u, v, (z0 + z1) / 2);
    const face = (points: Vec[]) => {
      const a = sub(points[1]!, points[0]!), b = sub(points.at(-1)!, points[0]!);
      let n: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const middle = centroid(points);
      if (dot(n, sub(middle, inside)) < 0) n = [-n[0], -n[1], -n[2]];
      const length = Math.hypot(...n) || 1;
      const normal: Vec = [n[0] / length, n[1] / length, n[2] / length];
      all.push({ points, normal, middle, fill: tint(paint, 0.66 + 0.48 * Math.max(0, dot(normal, LIGHT))) });
    };
    low.forEach((p, i) => {
      const j = (i + 1) % 4;
      face([p, low[j]!, high[j]!, high[i]!]);
    });
    face(high);
  };
  // Four legs: skin below, wool from the knee up. They meet the body's underside and never go into it.
  for (const [u, v] of [[-0.11, -0.055], [-0.11, 0.055], [0.11, -0.055], [0.11, 0.055]] as const) {
    block(u, v, 0.022, 0.022, 0, 0.034, LEG);
    block(u, v, 0.027, 0.027, 0.034, 0.08, KNEE);
  }
  block(0, 0, 0.16, 0.1, 0.08, 0.233, WOOL);
  // The head: a plain skin block against the front of the body, its top 0.23 above the ground less the nod.
  const half = 0.04455, wide = 0.0462, top = 0.23 - nod;
  block(0.16 + half, 0, half, wide, top - 0.099, top, SKIN);
  return all;
}
