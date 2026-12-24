/**
 * The city of the illustrated look, in the materials of the settlement (settlement.ts) but twice as tall and
 * wider, so that the two are told apart at board size. There are three drafts, and CITY says which one is built.
 *
 * Shape only, so it can be tested alone; renderer.ts draws it through the board camera. Sizes below are the
 * settlement's "house units": u along the building, v across it (towards the viewer) and up; SIZE turns them
 * into board units.
 */
import type { Shape } from './boat.ts';
import { tint } from './house.ts';

/** `walls`: a keep in a ring of walls. `hall`: a great hall with a clock tower. `light`: a light tower among houses. */
export type CityModel = 'walls' | 'hall' | 'light';
export const CITY_MODELS: readonly CityModel[] = ['walls', 'hall', 'light'];
/** The one the game builds. */
export const CITY: CityModel = 'light';

type Vec = [x: number, y: number, up: number];
type Spot = [u: number, v: number];

const SIZE = 0.36, TURN = 0.55;
const STONE = '#aeb0b4', PALE = '#cfccc2', PLASTER = '#f3e6c8', BRICK = '#b7674a', DOOR = '#8a5a32', GLASS = '#ffe08a', FLAME = '#fff3b8';
const EDGE = 'rgba(0,0,0,.4)';
/** How much darker the edges of a roof are than its slopes. */
const LIP = 0.62;
const LIGHT: Vec = [-0.6, 0.55, 0.58];

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const centroid = (p: Vec[]): Vec => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i]!, 0) / p.length) as Vec;
const at = (u: number, v: number, up: number): Vec =>
  [SIZE * (u * Math.cos(TURN) - v * Math.sin(TURN)), SIZE * (u * Math.sin(TURN) + v * Math.cos(TURN)), SIZE * up];

/** A rectangle on the ground: from u0 to u1 along the building, v0 to v1 across it. */
const area = (u0: number, u1: number, v0: number, v1: number): Spot[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const square = (u: number, v: number, half: number) => area(u - half, u + half, v - half, v + half);
/** An even polygon around a place. */
const ring = (u: number, v: number, radius: number, sides: number, from = 0): Spot[] =>
  Array.from({ length: sides }, (_, i) => {
    const a = from + (i / sides) * 2 * Math.PI;
    return [u + Math.cos(a) * radius, v + Math.sin(a) * radius];
  });

interface Face { points: Vec[]; fill: string; near: number }

/** Collects the faces of a city that its camera sees, part by part: a later part is painted over an earlier one. */
class Builder {
  private parts: Face[][] = [];
  readonly colour: string;
  readonly view: Vec;
  constructor(colour: string, view: Vec) { this.colour = colour; this.view = view; }

  /** Start the next part. Within it, faces are painted by layer, then far to near. */
  part() { this.parts.push([]); }

  get faces(): Face[] { return this.parts.flatMap((part) => part.sort((a, b) => a.near - b.near)); }

  /** One flat face, left out if turned away. `inside` is any point behind it. */
  face(points: Vec[], paint: string, inside: Vec, layer = 0, shadeBy = 1) {
    const a = sub(points[1]!, points[0]!), b = sub(points.at(-1)!, points[0]!);
    let n: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const mid = centroid(points);
    if (dot(n, sub(mid, inside)) < 0) n = [-n[0], -n[1], -n[2]];
    if (dot(n, this.view) <= 0) return;
    const lit = 0.66 + 0.48 * Math.max(0, dot(n, LIGHT) / (Math.hypot(...n) || 1));
    this.parts.at(-1)!.push({ points, fill: tint(paint, shadeBy * lit), near: dot(mid, this.view) + layer });
  }

  /** Walls between two outlines with as many corners, the higher one closed on top. */
  block(low: Spot[], z0: number, high: Spot[], z1: number, paint: string, layer = 0, shadeBy = 1) {
    const [u, v] = [0, 1].map((i) => low.reduce((s, p) => s + p[i]!, 0) / low.length) as Spot;
    low.forEach((p, i) => {
      const j = (i + 1) % low.length;
      this.face([at(...p, z0), at(...low[j]!, z0), at(...high[j]!, z1), at(...high[i]!, z1)], paint, at(u, v, (z0 + z1) / 2), layer, shadeBy);
    });
    this.face(high.map((p) => at(...p, z1)), paint, at(u, v, -5), layer, shadeBy);
  }

  /** A pointed roof in the player's colour over an outline, with a dark edge around its foot. */
  spire(line: Spot[], z0: number, z1: number, layer = 0) {
    const [u, v] = [0, 1].map((i) => line.reduce((s, p) => s + p[i]!, 0) / line.length) as Spot;
    this.block(line, z0, line, z0 + 0.05, this.colour, layer, LIP);
    line.forEach((p, i) => {
      const q = line[(i + 1) % line.length]!;
      this.face([at(...p, z0 + 0.05), at(...q, z0 + 0.05), at(u, v, z1)], this.colour, at(u, v, z0), layer + 1);
    });
  }

  /** A door or window on a wall that looks across the building (at v), or with `end` along it (at u). */
  pane(u: number, v: number, z0: number, z1: number, half: number, paint: string, layer: number, end = false) {
    const p = (o: number, up: number) => (end ? at(u + 0.006, v + o, up) : at(u + o, v + 0.006, up));
    this.face([p(-half, z0), p(half, z0), p(half, z1), p(-half, z1)], paint, end ? at(u - 1, v, z0) : at(u, v - 1, z0), layer);
  }

  /**
   * A gabled building around (u, v), `long` to each end of its ridge and `w` to each side: stone foot, walls
   * and gables, then a thick roof. `turned` runs the ridge across, so that a gable faces the viewer.
   */
  gabled(u: number, v: number, long: number, w: number, wall: number, rise: number, turned = false, floor = 0) {
    const p = (a: number, b: number, up: number) => (turned ? at(u + b, v + a, floor + up) : at(u + a, v + b, floor + up));
    const box = (a: number, b: number) => (turned ? area(u - b, u + b, v - a, v + a) : area(u - a, u + a, v - b, v + b));
    const inside = p(0, 0, wall / 2);
    this.block(box(long + 0.04, w + 0.04), floor, box(long + 0.04, w + 0.04), floor + 0.09, STONE);
    this.block(box(long, w), floor + 0.09, box(long, w), floor + wall, PLASTER, 1);
    for (const a of [-long, long]) this.face([p(a, -w, wall), p(a, w, wall), p(a, 0, wall + rise)], PLASTER, inside, 2);
    const b = long + 0.08, low = wall - 0.04, ridge = wall + rise, thick = 0.055;
    for (const side of [-1, 1]) {
      const eave = side * (w + 0.09);
      const top = [p(-b, eave, low + thick), p(b, eave, low + thick), p(b, 0, ridge + 0.03), p(-b, 0, ridge + 0.03)];
      this.face(top, this.colour, p(0, 0, -1), 4);
      this.face([p(-b, eave, low), p(b, eave, low), top[1]!, top[0]!], this.colour, p(0, 0, low), 4, LIP);
      for (const a of [-b, b]) {
        this.face([p(a, eave, low), p(a, 0, ridge - 0.035), p(a, 0, ridge + 0.03), p(a, eave, low + thick)], this.colour, p(0, eave, low), 4, LIP);
      }
    }
  }
}

/** The outline that each draft covers on the ground: its shadow, and where roads stop. All are convex. */
const GROUND: Record<CityModel, Spot[]> = {
  walls: ring(0, 0, 1.02, 6),
  hall: [[-1.02, -0.5], [1.02, -0.5], [1.02, 0.72], [0.3, 0.86], [-0.3, 0.86], [-1.02, 0.72]],
  light: ring(0, 0.04, 1.02, 8, Math.PI / 8),
};

const DRAFTS: Record<CityModel, (b: Builder) => void> = {
  walls(b) {
    const corners = ring(0, 0, 0.86, 6);
    type Piece = { v: number; draw: () => void };
    const near = ([u, v]: Spot) => dot(at(u, v, 0), b.view);
    const pieces: Piece[] = corners.map((p) => ({ v: near(p), draw: () => {
      b.block(ring(...p, 0.17, 8), 0, ring(...p, 0.15, 8), 0.46, STONE);
      b.spire(ring(...p, 0.2, 8), 0.46, 0.78, 2);
    } }));
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % 6]!, mid: Spot = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const thin = 0.9; // The inner side of the wall, as a share of the way out.
      const wall = (from: number, to: number): Spot[] => {
        const on = (k: number, r: number): Spot => [(p[0] + (q[0] - p[0]) * k) * r, (p[1] + (q[1] - p[1]) * k) * r];
        return [on(from, 1), on(to, 1), on(to, thin), on(from, thin)];
      };
      pieces.push({ v: near(mid), draw: () => {
        b.block(wall(0, 1), 0, wall(0, 1), 0.27, PALE);
        for (const k of [0.27, 0.5, 0.73]) b.block(wall(k - 0.065, k + 0.065), 0.27, wall(k - 0.065, k + 0.065), 0.35, PALE, 1);
        if (i === 1) b.pane(mid[0], mid[1], 0, 0.21, 0.13, DOOR, 3);
      } });
    });
    pieces.push({ v: near([-0.12, -0.16]), draw: () => {
      b.block(square(-0.12, -0.16, 0.27), 0, square(-0.12, -0.16, 0.25), 0.95, PLASTER);
      b.pane(-0.12, 0.093, 0.62, 0.8, 0.06, GLASS, 1);
      b.pane(0.133, -0.16, 0.62, 0.8, 0.06, GLASS, 1, true);
      b.spire(square(-0.12, -0.16, 0.34), 0.95, 1.5, 2);
    } });
    pieces.push({ v: near([0.2, 0.3]), draw: () => {
      b.gabled(0.2, 0.32, 0.24, 0.17, 0.3, 0.18);
      b.pane(0.2, 0.49, 0.12, 0.24, 0.05, GLASS, 3);
    } });
    // The yard inside the walls.
    b.part();
    b.block(corners, 0, corners, 0.03, PALE, 0, 0.9);
    for (const piece of pieces.sort((x, y) => x.v - y.v)) { b.part(); piece.draw(); }
  },

  hall(b) {
    b.part();
    b.gabled(0, 0, 0.88, 0.36, 0.52, 0.32);
    for (const u of [-0.7, 0.7]) {
      b.part();
      b.gabled(u * 0.86, 0.32, 0.34, 0.25, 0.4, 0.24, true);
      b.pane(u * 0.86, 0.66, 0.16, 0.34, 0.075, GLASS, 3);
    }
    b.part();
    const tower = (half: number) => square(0, 0.46, half);
    b.block(tower(0.27), 0, tower(0.27), 0.12, STONE);
    b.block(tower(0.23), 0.12, tower(0.22), 1.3, PLASTER, 1);
    b.pane(0, 0.69, 0.12, 0.36, 0.1, DOOR, 3);
    b.block(tower(0.26), 0.88, tower(0.26), 0.94, STONE, 2);
    // The clock.
    const dial = (radius: number) => ring(0, 1.13, radius, 12).map(([u, z]) => at(u, 0.69, z));
    b.face(dial(0.14), STONE, at(0, 0, 1.13), 4);
    b.face(dial(0.105), FLAME, at(0, 0, 1.13), 5);
    b.pane(0.227, 0.46, 1.03, 1.2, 0.07, GLASS, 4, true);
    b.spire(tower(0.28), 1.3, 1.92, 6);
  },

  light(b) {
    // A stone quay under all of it.
    b.part();
    b.block(GROUND.light, 0, ring(0, 0.04, 0.98, 8, Math.PI / 8), 0.09, PALE);
    b.part();
    b.gabled(0.46, -0.34, 0.32, 0.23, 0.4, 0.24, false, 0.09);
    b.part();
    const [u, v] = [-0.26, -0.26];
    b.block(ring(u, v, 0.34, 12), 0.09, ring(u, v, 0.32, 12), 0.2, STONE);
    // A pale tower with a band in the player's colour.
    b.block(ring(u, v, 0.29, 12), 0.2, ring(u, v, 0.26, 12), 0.68, PLASTER, 1);
    b.block(ring(u, v, 0.26, 12), 0.68, ring(u, v, 0.24, 12), 0.92, b.colour, 2);
    b.block(ring(u, v, 0.24, 12), 0.92, ring(u, v, 0.22, 12), 1.16, PLASTER, 3);
    b.block(ring(u, v, 0.31, 12), 1.16, ring(u, v, 0.31, 12), 1.22, STONE, 4);
    b.block(ring(u, v, 0.18, 8), 1.22, ring(u, v, 0.18, 8), 1.54, FLAME, 5, 1.1);
    b.spire(ring(u, v, 0.215, 12), 1.54, 1.86, 6);
    b.part();
    b.gabled(-0.42, 0.36, 0.33, 0.24, 0.34, 0.22, true, 0.09);
    b.pane(-0.42, 0.69, 0.18, 0.4, 0.08, DOOR, 3);
    b.part();
    b.block(square(0.6, 0.3, 0.07), 0.62, square(0.6, 0.3, 0.07), 0.84, BRICK, 6);
    b.gabled(0.32, 0.38, 0.38, 0.25, 0.42, 0.26, false, 0.09);
    for (const x of [0.12, 0.5]) b.pane(x, 0.63, 0.25, 0.4, 0.07, GLASS, 3);
  },
};

/** Whether this place, in board units from the spot, is under the city, so that roads stop there. */
export function underCity(x: number, y: number, model: CityModel = CITY): boolean {
  const u = (x * Math.cos(TURN) + y * Math.sin(TURN)) / SIZE, v = (-x * Math.sin(TURN) + y * Math.cos(TURN)) / SIZE;
  const line = GROUND[model];
  // All outlines run the same way round, so inside is on the same side of every edge.
  return line.every(([u0, v0], i) => {
    const [u1, v1] = line[(i + 1) % line.length]!;
    return ((u1 - u0) * (v - v0) - (v1 - v0) * (u - u0)) / Math.hypot(u1 - u0, v1 - v0) > -0.05;
  });
}

/** The city's shadow, which stays on the ground while a new one comes down. */
export const cityShadow = (model: CityModel = CITY): Shape[] =>
  [{ points: GROUND[model].map(([u, v]) => at(u * 1.05 + 0.04, v * 1.05, 0)), fill: 'rgba(0,0,0,.26)' }];

const built = new Map<string, Shape[]>();
/** The city in a player's colour ('#rrggbb'), in the order to paint it. `view` points from it to the camera and has length 1. */
export function cityShapes(colour: string, view: Vec, model: CityModel = CITY): Shape[] {
  const key = `${model} ${colour} ${view}`;
  let shapes = built.get(key);
  if (!shapes) {
    const builder = new Builder(colour, view);
    DRAFTS[model](builder);
    shapes = builder.faces.map(({ points, fill }) => ({ points, fill, stroke: EDGE, width: 0.005 }));
    built.set(key, shapes);
  }
  return shapes;
}
