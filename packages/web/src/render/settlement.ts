/**
 * The built settlement of the illustrated look: a house with a roof that slopes to all four sides and two
 * small gabled sheds angled towards it, standing on the ground. This is L1 of the settlement mockups.
 *
 * Shape only, so it can be tested alone; renderer.ts draws it. Like the boat, it is seen from about 27
 * degrees above (see README, "Mockup viewing angle"), in parallel projection, so every one looks alike.
 * "House units" below are those of the mockup: SIZE, times a building's own size, turns them into board units.
 */
import type { Shape } from './boat.ts';
import { houseDepth, seen, tint } from './house.ts';

type Vec = [x: number, y: number, up: number];
type Spot = [u: number, v: number];

const SIZE = 0.36, TURN = 0.55;
/** Where each building stands, its own size and turn. */
const YARD = [
  { kind: 'hip', u: 0, v: -0.46, size: 0.7, turn: 0 },
  { kind: 'shed', u: -0.56, v: 0.34, size: 0.5, turn: 1.35 },
  { kind: 'shed', u: 0.6, v: 0.36, size: 0.5, turn: -1.35 },
] as const;
const STONE = '#aeb0b4', PLASTER = '#f3e6c8', BRICK = '#b7674a', DOOR = '#8a5a32', GLASS = '#ffe08a';
const EDGE = 'rgba(0,0,0,.4)';
/** How much darker the edges of a roof are than its slopes. */
const LIP = 0.62;
/** Height, in board units, above which things stand out in stereo much less. */
const FLOOR = 0.1;

const VIEW: Vec = [0, 1, 0.5];
const LIGHT: Vec = [-0.6, 0.55, 0.58];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const centroid = (p: Vec[]): Vec => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i]!, 0) / p.length) as Vec;

interface Face { points: Vec[]; fill: string; near: number }

/** Puts a point of one building, along it (u), across it (v) and up, into board units from the spot. */
const frame = (x: number, y: number, size: number, turn: number) => (u: number, v: number, up: number): Vec =>
  [x + size * (u * Math.cos(turn) - v * Math.sin(turn)), y + size * (u * Math.sin(turn) + v * Math.cos(turn)), size * up];

/** The buildings, the farthest first. */
const placed = () => {
  const whole = frame(0, 0, SIZE, TURN);
  return YARD.map((b) => {
    const [x, y] = whole(b.u, b.v, 0);
    return { kind: b.kind, x, y, at: frame(x, y, SIZE * b.size, TURN + b.turn) };
  }).sort((a, b) => a.y - b.y);
};

const rectangle = (u: number, v: number): Spot[] => [[-u, -v], [u, -v], [u, v], [-u, v]];

function faces(colour: string): Face[] {
  const all: Face[] = [];
  placed().forEach(({ kind, at }, order) => {
    /** One flat face: left out if turned away. Higher layers are painted later, over nearer buildings last. */
    const face = (points: Vec[], paint: string, inside: Vec, layer: number, shadeBy = 1) => {
      const a = sub(points[1]!, points[0]!), b = sub(points.at(-1)!, points[0]!);
      let n: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const mid = centroid(points);
      if (dot(n, sub(mid, inside)) < 0) n = [-n[0], -n[1], -n[2]];
      if (dot(n, VIEW) <= 0) return;
      const lit = 0.66 + 0.48 * Math.max(0, dot(n, LIGHT) / (Math.hypot(...n) || 1));
      all.push({ points, fill: tint(paint, shadeBy * lit), near: dot(mid, VIEW) + order * 20 + layer });
    };
    const ring = (line: Spot[], up: number) => line.map(([u, v]) => at(u, v, up));
    /** Walls on a footprint between two heights, closed on top. */
    const block = (line: Spot[], z0: number, z1: number, paint: string, layer: number) => {
      const [u, v] = [0, 1].map((i) => line.reduce((s, p) => s + p[i]!, 0) / line.length) as Spot;
      const low = ring(line, z0), high = ring(line, z1);
      low.forEach((p, i) => {
        const j = (i + 1) % line.length;
        face([p, low[j]!, high[j]!, high[i]!], paint, at(u, v, (z0 + z1) / 2), layer);
      });
      face(high, paint, at(0, 0, -5), layer);
    };
    /** A door or window pane, flat on the front wall. */
    const pane = (u: number, v: number, z0: number, z1: number, half: number, paint: string) =>
      face([at(u - half, v + 0.006, z0), at(u + half, v + 0.006, z0), at(u + half, v + 0.006, z1), at(u - half, v + 0.006, z1)], paint, at(u, 0, z0), 3);

    if (kind === 'hip') {
      block(rectangle(0.6, 0.42), 0, 0.09, STONE, 0);
      block(rectangle(0.56, 0.38), 0.09, 0.34, PLASTER, 1);
      pane(-0.14, 0.38, 0.09, 0.27, 0.09, DOOR);
      pane(0.26, 0.38, 0.16, 0.28, 0.07, GLASS);
      const eave = ring(rectangle(0.68, 0.49), 0.32), lip = ring(rectangle(0.68, 0.49), 0.38);
      const a = at(-0.24, 0, 0.62), b = at(0.24, 0, 0.62);
      eave.forEach((p, i) => face([p, eave[(i + 1) % 4]!, lip[(i + 1) % 4]!, lip[i]!], colour, at(0, 0, 0.35), 4, LIP));
      const [p, q, r, s] = lip as [Vec, Vec, Vec, Vec];
      for (const slope of [[p, q, b, a], [q, r, b], [r, s, a, b], [s, p, a]]) face(slope, colour, at(0, 0, 0), 5);
      return;
    }

    // A gabled shed: stone foot, walls and gables, then a thick roof with its ridge beam and chimney.
    const WALL = 0.36, RISE = 0.24, HALF = 0.69, EAVE = 0.48, THICK = 0.055;
    const inside = at(0, 0, WALL / 2);
    block(rectangle(0.64, 0.42), 0, 0.09, STONE, 0);
    block(rectangle(0.6, 0.38), 0.09, WALL, PLASTER, 1);
    for (const u of [-0.6, 0.6]) face([at(u, -0.38, WALL), at(u, 0.38, WALL), at(u, 0, WALL + RISE)], PLASTER, inside, 2);
    pane(0, 0.38, 0.09, 0.28, 0.09, DOOR);
    pane(0.34, 0.38, 0.17, 0.29, 0.07, GLASS);
    const low = WALL - 0.04, ridge = WALL + RISE;
    for (const side of [-1, 1]) {
      const eave = side * EAVE;
      const top = [at(-HALF, eave, low + THICK), at(HALF, eave, low + THICK), at(HALF, 0, ridge + 0.02), at(-HALF, 0, ridge + 0.02)];
      face(top, colour, at(0, 0, -1), 4);
      face([at(-HALF, eave, low), at(HALF, eave, low), top[1]!, top[0]!], colour, at(0, 0, low), 4, LIP);
      for (const u of [-HALF, HALF]) {
        face([at(u, eave, low), at(u, 0, ridge - 0.035), at(u, 0, ridge + 0.02), at(u, eave, low + THICK)], colour, at(0, eave, low), 4, LIP);
      }
    }
    const beam = (z0: number, z1: number) => [at(-0.71, -0.035, z0), at(0.71, -0.035, z0), at(0.71, 0.035, z0), at(-0.71, 0.035, z0), at(-0.71, -0.035, z1), at(0.71, -0.035, z1), at(0.71, 0.035, z1), at(-0.71, 0.035, z1)];
    const corners = beam(ridge, ridge + 0.045);
    for (const ids of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]) {
      face(ids.map((i) => corners[i]!), colour, at(0, 0, ridge + 0.02), 5, LIP);
    }
    const chimney = (half: number): Spot[] => [[-0.34 - half, -0.14 - half], [-0.34 + half, -0.14 - half], [-0.34 + half, -0.14 + half], [-0.34 - half, -0.14 + half]];
    block(chimney(0.07), 0.45, 0.66, BRICK, 6);
    block(chimney(0.095), 0.66, 0.71, STONE, 6.5);
  });
  return all.sort((a, b) => a.near - b.near);
}

/** Ground x and y and height to a point of a Shape. */
const point = ([x, y, up]: Vec): [number, number, number] => [...seen([x, y, up]), houseDepth(up, FLOOR)];

/** The shadows of the three buildings. They stay on the ground while a new settlement comes down. */
export const settlementShadow = (): Shape[] => placed().map(({ kind, at }) => ({
  points: (kind === 'hip' ? rectangle(0.7, 0.48) : rectangle(0.71, 0.49)).map(([u, v]) => point(at(u + 0.01, v, 0))),
  fill: 'rgba(0,0,0,.24)',
}));

const built = new Map<string, Shape[]>();
/** The settlement in a player's colour ('#rrggbb'), in the order to paint it. */
export function settlementShapes(colour: string): Shape[] {
  let shapes = built.get(colour);
  if (!shapes) {
    shapes = faces(colour).map(({ points, fill }) => ({ points: points.map(point), fill, stroke: EDGE, width: 0.005 }));
    built.set(colour, shapes);
  }
  return shapes;
}
