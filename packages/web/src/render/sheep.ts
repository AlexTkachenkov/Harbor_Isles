/**
 * The sheep of the illustrated look: a woolly block body on woolly-kneed legs, with a plain skin head.
 * Picked in the grassland mockup (`docs/drafts/angle-56deg/`), where it is one of five on a pasture.
 *
 * Shape only, so it can be tested alone; renderer.ts draws it. Unlike the boat and the houses, which
 * are seen from about 27 degrees, a sheep is seen from the angle of the board's own camera (camera.ts,
 * tilted 34 degrees from straight above), in parallel projection, so every sheep looks alike.
 * Sizes are in board units, where a tile's side is 1.
 */
import type { Shape } from './boat.ts';
import { TILT } from './camera.ts';
import { houseDepth, tint } from './house.ts';

type Vec = [x: number, y: number, up: number];

/** How much a step along the ground, and a step up, move a point on screen: the tile is squashed by cos, a height by sin. */
const GROUND = Math.cos(TILT), HEIGHT = Math.sin(TILT);
/** Towards the viewer and towards the light, for hiding far faces and shading the rest. */
const VIEW: Vec = [0, HEIGHT, GROUND];
const LIGHT: Vec = [-0.6, 0.55, 0.58];

/** A point of a sheep, from its spot on the ground, to [right, down] on screen, in board units. */
export const viewed = ([dx, dy, up]: Vec): [number, number] => [dx, dy * GROUND - up * HEIGHT];

const WOOL = '#f6f6f2', KNEE = '#e9e9e2', SKIN = '#d9c5ab', LEG = '#bfae97';
const EDGE = 'rgba(0,0,0,.4)';
/** Height, in board units, above which things stand out in stereo much less. */
const FLOOR = 0.1;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const centroid = (p: Vec[]): Vec => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i]!, 0) / p.length) as Vec;

interface Face { points: Vec[]; fill: string; near: number }

/**
 * The faces of a sheep that show, far to near. It faces along the ground's x, turned by `turn` about the
 * vertical; `size` 1 has a body 0.32 long. The head hangs lower by `nod`, in sheep units, as when grazing.
 */
export function sheepFaces(size = 1, turn = 0.6, nod = 0.03): Face[] {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const at = (u: number, v: number, up: number): Vec => [size * (u * cos - v * sin), size * (u * sin + v * cos), size * up];
  const all: Face[] = [];
  /** A block: its middle (u, v), its half length and half width, and from z0 up to z1. The bottom is never seen. */
  const block = (u: number, v: number, hu: number, hv: number, z0: number, z1: number, paint: string) => {
    const low = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([a, b]) => at(u + a!, v + b!, z0));
    const high = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([a, b]) => at(u + a!, v + b!, z1));
    const inside = at(u, v, (z0 + z1) / 2);
    const face = (points: Vec[]) => {
      const a = sub(points[1]!, points[0]!), b = sub(points.at(-1)!, points[0]!);
      let n: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const mid = centroid(points);
      if (dot(n, sub(mid, inside)) < 0) n = [-n[0], -n[1], -n[2]];
      if (dot(n, VIEW) <= 0) return;
      const lit = 0.66 + 0.48 * Math.max(0, dot(n, LIGHT) / (Math.hypot(...n) || 1));
      all.push({ points, fill: tint(paint, lit), near: dot(mid, VIEW) });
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
  return all.sort((a, b) => a.near - b.near);
}

/** Ground x and y and height to a point of a Shape. */
const point = ([x, y, up]: Vec): [number, number, number] => [...viewed([x, y, up]), houseDepth(up, FLOOR)];

const built = new Map<string, Shape[]>();
/** A sheep and its shadow, in the order to paint them. */
export function sheepShapes(size = 1, turn = 0.6, nod = 0.03): Shape[] {
  const key = `${size}|${turn}|${nod}`;
  let shapes = built.get(key);
  if (!shapes) {
    const cos = Math.cos(turn), sin = Math.sin(turn);
    const shadow = Array.from({ length: 14 }, (_, i): [number, number, number] => {
      const a = (i * 2 * Math.PI) / 14, u = 0.2 * size * Math.cos(a), v = 0.12 * size * Math.sin(a);
      return [...viewed([u * cos - v * sin + 0.03 * size, u * sin + v * cos + 0.03 * size, 0]), 0];
    });
    shapes = [
      { points: shadow, fill: 'rgba(0,0,0,.2)' },
      ...sheepFaces(size, turn, nod).map(({ points, fill }) => ({ points: points.map(point), fill, stroke: EDGE, width: 0.005 })),
    ];
    built.set(key, shapes);
  }
  return shapes;
}
