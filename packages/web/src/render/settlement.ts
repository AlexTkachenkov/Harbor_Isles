/**
 * The built settlement of the illustrated look: a gabled house with a smooth roof, a chimney and a wing
 * towards the viewer, standing on the ground. This is H of the settlement mockups.
 *
 * Shape only, so it can be tested alone; renderer.ts draws it. Its points are places in the world. A
 * built or chosen one goes through the board camera, so it looks different at the back of the board and at
 * the front; the small ones that hover over the open spots are drawn the same everywhere (PARALLEL).
 * "House units" below are those of the mockup; SIZE turns them into board units.
 */
import type { Shape } from './boat.ts';
import { tint } from './house.ts';

type Vec = [x: number, y: number, up: number];
type Spot = [u: number, v: number];

const SIZE = 0.36, TURN = 0.55;
const STONE = '#aeb0b4', PLASTER = '#f3e6c8', BRICK = '#b7674a', DOOR = '#8a5a32', GLASS = '#ffe08a';
const EDGE = 'rgba(0,0,0,.4)';
/** How much darker the edges of a roof are than its slopes. */
const LIP = 0.62;

/** Towards the viewer of the floating houses: about 27 degrees above (see README, "Mockup viewing angle"). */
export const PARALLEL: Vec = [0, 2 / Math.sqrt(5), 1 / Math.sqrt(5)];
const LIGHT: Vec = [-0.6, 0.55, 0.58];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const centroid = (p: Vec[]): Vec => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i]!, 0) / p.length) as Vec;

interface Face { points: Vec[]; fill: string; near: number }

/** Puts a point of the house, along it (u), across it (v) and up, into board units from the spot. */
const at = (u: number, v: number, up: number): Vec =>
  [SIZE * (u * Math.cos(TURN) - v * Math.sin(TURN)), SIZE * (u * Math.sin(TURN) + v * Math.cos(TURN)), SIZE * up];

const rectangle = (u: number, v: number): Spot[] => [[-u, -v], [u, -v], [u, v], [-u, v]];

/** A rectangle on the ground: from u0 to u1 along the house, v0 to v1 across it. */
const area = (u0: number, u1: number, v0: number, v1: number): Spot[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

function faces(colour: string, view: Vec): Face[] {
  const all: Face[] = [];
  /** One flat face: left out if turned away. Higher layers are painted later. */
  const face = (points: Vec[], paint: string, inside: Vec, layer: number, shadeBy = 1) => {
    const a = sub(points[1]!, points[0]!), b = sub(points.at(-1)!, points[0]!);
    let n: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const mid = centroid(points);
    if (dot(n, sub(mid, inside)) < 0) n = [-n[0], -n[1], -n[2]];
    if (dot(n, view) <= 0) return;
    const lit = 0.66 + 0.48 * Math.max(0, dot(n, LIGHT) / (Math.hypot(...n) || 1));
    all.push({ points, fill: tint(paint, shadeBy * lit), near: dot(mid, view) + layer });
  };
  /** Walls on a footprint between two heights, closed on top. */
  const block = (line: Spot[], z0: number, z1: number, paint: string, layer: number) => {
    const [u, v] = [0, 1].map((i) => line.reduce((s, p) => s + p[i]!, 0) / line.length) as Spot;
    const low = line.map((p) => at(...p, z0)), high = line.map((p) => at(...p, z1));
    low.forEach((p, i) => {
      const j = (i + 1) % line.length;
      face([p, low[j]!, high[j]!, high[i]!], paint, at(u, v, (z0 + z1) / 2), layer);
    });
    face(high, paint, at(0, 0, -5), layer);
  };
  /** A door or window pane, flat on a wall that faces across the house. */
  const pane = (u: number, v: number, z0: number, z1: number, half: number, paint: string, layer: number) =>
    face([at(u - half, v + 0.006, z0), at(u + half, v + 0.006, z0), at(u + half, v + 0.006, z1), at(u - half, v + 0.006, z1)], paint, at(u, 0, z0), layer);

  /**
   * A gabled building from a0 to a1 along its ridge and `w` to each side: stone foot, walls and gables,
   * then a thick roof with its ridge beam. `turned` runs the ridge across the house, for the wing.
   */
  const gabled = (a0: number, a1: number, w: number, wall: number, rise: number, layer: number, turned = false) => {
    const p = (a: number, b: number, up: number) => (turned ? at(b, a, up) : at(a, b, up));
    const rect = (b0: number, b1: number, half: number) => (turned ? area(-half, half, b0, b1) : area(b0, b1, -half, half));
    const mid = (a0 + a1) / 2, inside = p(mid, 0, wall / 2);
    block(rect(a0 - 0.04, a1 + 0.04, w + 0.04), 0, 0.09, STONE, layer);
    block(rect(a0, a1, w), 0.09, wall, PLASTER, layer + 1);
    for (const a of [a0, a1]) face([p(a, -w, wall), p(a, w, wall), p(a, 0, wall + rise)], PLASTER, inside, layer + 2);
    const b0 = a0 - 0.09, b1 = a1 + 0.09, low = wall - 0.04, ridge = wall + rise, thick = 0.055;
    for (const side of [-1, 1]) {
      const eave = side * (w + 0.1);
      const top = [p(b0, eave, low + thick), p(b1, eave, low + thick), p(b1, 0, ridge + 0.02), p(b0, 0, ridge + 0.02)];
      face(top, colour, p(mid, 0, -1), layer + 4);
      face([p(b0, eave, low), p(b1, eave, low), top[1]!, top[0]!], colour, p(mid, 0, low), layer + 4, LIP);
      for (const a of [b0, b1]) {
        face([p(a, eave, low), p(a, 0, ridge - 0.035), p(a, 0, ridge + 0.02), p(a, eave, low + thick)], colour, p(mid, eave, low), layer + 4, LIP);
      }
    }
    const beam = (up: number) => rect(a0 - 0.11, a1 + 0.11, 0.035).map((spot) => at(...spot, up));
    const under = beam(ridge), over = beam(ridge + 0.045);
    under.forEach((q, i) => {
      const j = (i + 1) % 4;
      face([q, under[j]!, over[j]!, over[i]!], colour, p(mid, 0, ridge + 0.02), layer + 5, LIP);
    });
    face(over, colour, at(0, 0, -5), layer + 5, LIP);
  };

  gabled(-0.66, 0.56, 0.32, 0.36, 0.24, 0);
  pane(-0.4, 0.32, 0.17, 0.29, 0.07, GLASS, 3);
  const chimney = (half: number) => area(-0.42 - half, -0.42 + half, -0.12 - half, -0.12 + half);
  block(chimney(0.07), 0.45, 0.66, BRICK, 6);
  block(chimney(0.095), 0.66, 0.71, STONE, 6.5);
  // The wing, with the door on its front.
  gabled(0.2, 0.72, 0.26, 0.3, 0.19, 7, true);
  pane(0, 0.72, 0.09, 0.26, 0.08, DOOR, 10);
  return all.sort((a, b) => a.near - b.near);
}

/** Whether this place, in board units from the spot, is under the house or its wing, roofs included. */
export function underSettlement(x: number, y: number): boolean {
  const u = (x * Math.cos(TURN) + y * Math.sin(TURN)) / SIZE, v = (-x * Math.sin(TURN) + y * Math.cos(TURN)) / SIZE, m = 0.05;
  return (u > -0.77 - m && u < 0.67 + m && Math.abs(v) < 0.42 + m) || (Math.abs(u) < 0.36 + m && v > 0 && v < 0.83 + m);
}

/** The shadows of the house and its wing. They stay on the ground while a new settlement comes down. */
export const settlementShadow = (): Shape[] => [area(-0.69, 0.61, -0.36, 0.36), area(-0.3, 0.3, 0.2, 0.76)]
  .map((line) => ({ points: line.map((spot) => at(...spot, 0)), fill: 'rgba(0,0,0,.24)' }));

const built = new Map<string, Shape[]>();
/**
 * The settlement in a player's colour ('#rrggbb'), in the order to paint it. `view` points from it to
 * the camera and has length 1, as the order of the parts depends on it.
 */
export function settlementShapes(colour: string, view: Vec = PARALLEL): Shape[] {
  const key = `${colour} ${view}`;
  let shapes = built.get(key);
  if (!shapes) {
    shapes = faces(colour, view).map(({ points, fill }) => ({ points, fill, stroke: EDGE, width: 0.005 }));
    built.set(key, shapes);
  }
  return shapes;
}
