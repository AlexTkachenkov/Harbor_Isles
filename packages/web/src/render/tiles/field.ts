/** Wheat: a block of standing wheat with a windmill, and a road and a farmyard in front of it. */
import { fence } from './props.ts';
import { HEXAGON, Scene, inside, random, type Face, type Flat, type Model, type Vec } from './scene.ts';

/** How high the wheat stands, and with it the yard of the mill and the threshing floor in the middle. */
const CROP = 0.12;
const MILL: Flat = [-0.5, -0.5];
/** The middle of the sails. */
const HUB: Vec = [MILL[0], MILL[1] + 0.085, CROP + 0.33];
/** Radians a second. */
const SPIN = 0.5;

/** The part of the tile between these distances down it. */
function strip(from: number, to: number): Flat[] {
  const cut = (shape: Flat[], at: number, keep: (y: number) => boolean) => shape.flatMap((p, i): Flat[] => {
    const q = shape[(i + 1) % shape.length]!;
    const crossing: Flat = [p[0] + ((q[0] - p[0]) * (at - p[1])) / (q[1] - p[1]), at];
    if (keep(p[1])) return keep(q[1]) ? [q] : [crossing];
    return keep(q[1]) ? [crossing, q] : [];
  });
  return cut(cut(HEXAGON, from, (y) => y >= from), to, (y) => y <= to);
}
const disc = (x: number, y: number, r: number, n: number): Flat[] =>
  Array.from({ length: n }, (_, i) => [x + r * Math.cos((i * 2 * Math.PI) / n), y + r * 0.9 * Math.sin((i * 2 * Math.PI) / n)]);

/** Ears of wheat: small four-sided cones in an uneven grid. */
function ears(s: Scene, shape: Flat[], step: number, skip: (x: number, y: number) => boolean) {
  const next = random(21), xs = shape.map((p) => p[0]), ys = shape.map((p) => p[1]);
  for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step * 0.85) {
    for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) {
      const px = x + (next() - 0.5) * step * 0.7, py = y + (next() - 0.5) * step * 0.6, k = next();
      if (!inside(shape, px, py) || skip(px, py)) continue;
      s.cone(px + 0.008 * Math.sin(px * 5 + py * 3), py, 0.017, CROP - 0.01, 0.06 + 0.02 * k, 4, k > 0.5 ? '#f2cf5b' : '#e2b83f', k * 3);
    }
  }
}

function barn(s: Scene, x: number, y: number) {
  const [long, wide, wall, ridge] = [0.15, 0.1, 0.1, 0.18];
  const roof = '#6b4a3a';
  s.solid([
    [x - long, y - wide, 0], [x + long, y - wide, 0], [x + long, y + wide, 0], [x - long, y + wide, 0],
    [x - long, y - wide, wall], [x + long, y - wide, wall], [x + long, y + wide, wall], [x - long, y + wide, wall],
    [x - long, y, ridge], [x + long, y, ridge],
  ], [[0, 1, 5, 4], [3, 2, 6, 7], [1, 2, 6, 9, 5], [0, 3, 7, 8, 4], { ids: [4, 5, 9, 8], colour: roof }, { ids: [7, 6, 9, 8], colour: roof }],
  '#b5482f', { inside: [x, y, wall * 0.8] });
  s.box(x, y + 0.101, 0.04, 0.004, 0, 0.07, '#4b2a1e');
}

function silo(s: Scene, x: number, y: number) {
  s.frustum(x, y, 0.06, 0.06, 0, 0.26, 8, '#c9ccd2');
  s.cone(x, y, 0.07, 0.26, 0.06, 8, '#8a5e38');
}

function haystack(s: Scene, x: number, y: number, size: number) {
  s.box(x, y, 0.2 * size, 0.2 * size, 0, 0.12 * size, '#c9a032');
  s.cone(x, y, 0.28 * size, 0.12 * size, 0.22 * size, 4, '#d9b43e', Math.PI / 4);
}

function bale(s: Scene, x: number, y: number, turn: number) {
  s.beam(x, y, 0.1, 0.06, turn, 0, 0.09, '#d9b43e');
  s.beam(x, y, 0.102, 0.062, turn, 0.04, 0.05, '#8a6a30');
}

function hayWagon(s: Scene, x: number, y: number, turn: number) {
  const c = Math.cos(turn), n = Math.sin(turn);
  s.beam(x, y, 0.13, 0.07, turn, 0.05, 0.075, '#8a5e38');
  s.beam(x, y, 0.13, 0.008, turn, 0.075, 0.13, '#9a6e44');
  for (const u of [-0.08, 0.08]) for (const v of [-0.075, 0.075]) s.beam(x + u * c - v * n, y + u * n + v * c, 0.028, 0.008, turn, 0, 0.06, '#4b3a28');
  s.beam(x - 0.2 * c, y - 0.2 * n, 0.1, 0.008, turn, 0.06, 0.07, '#7a5230');
  s.frustum(x, y, 0.12, 0.06, 0.075, 0.09, 5, '#e0bb48', 0.3);
}

/** Small, as asked for when the whole board was compared (see the drafts' notes). */
function scarecrow(s: Scene, x: number, y: number, size = 0.3) {
  s.post(x, y, 0.016 * size, 0, 0.36 * size, '#7a5230');
  s.box(x, y, 0.13 * size, 0.014 * size, 0.24 * size, 0.265 * size, '#7a5230');
  s.box(x, y, 0.045 * size, 0.03 * size, 0.18 * size, 0.27 * size, '#c0392b');
  s.post(x, y, 0.04 * size, 0.36 * size, 0.06 * size, '#e9c9a0');
  s.cone(x, y, 0.08 * size, 0.41 * size, 0.07 * size, 4, '#3d2b1f');
}

/**
 * The mill without its sails, which turn. It is not part of the tile's picture: a road on the edge behind it is
 * painted after the land, and the mill has to stand in front of that road.
 */
export const mill: Face[] = (() => {
  const s = new Scene(0);
  const [x, y] = MILL;
  s.frustum(x, y, 0.15, 0.09, CROP, 0.1, 8, '#a79c88');
  s.frustum(x, y, 0.12, 0.07, CROP + 0.1, 0.3, 8, '#e8e0cf');
  s.cone(x, y, 0.1, CROP + 0.4, 0.1, 8, '#8a5e38');
  s.box(x, y + 0.1, 0.035, 0.012, CROP, CROP + 0.1, '#6b4a3a');
  s.post(HUB[0], HUB[1] - 0.01, 0.014, HUB[2] - 0.014, 0.03, '#4b3a28');
  return s.finish(['', '']).layers.flat();
})();

/** The four sails of the mill at this time in seconds. They face the front of the board. */
export function sails(time: number): Face[] {
  const s = new Scene(0);
  for (let k = 0; k < 4; k++) {
    const a = time * SPIN + (k * Math.PI) / 2, c = Math.cos(a), n = Math.sin(a);
    /** Upright shapes given as [along the arm, across it]. */
    const board = (shape: Flat[], colour: string) => {
      const at = ([long, wide]: Flat, back = 0): Vec => [HUB[0] + c * long - n * wide, HUB[1] + 0.008 - back, HUB[2] + n * long + c * wide];
      s.solid(shape.map((p) => at(p)), [[0, 1, 2, 3]], colour, { inside: at(shape[0]!, 0.1) });
    };
    board([[0.03, -0.008], [0.3, -0.008], [0.3, 0.008], [0.03, 0.008]], '#6b4a3a');
    board([[0.1, 0.008], [0.3, 0.008], [0.3, 0.085], [0.1, 0.085]], '#efe6d2');
  }
  return s.finish(['', '']).layers.flat();
}

export function field(): Model {
  const crop = strip(-1, 0.3);
  const s = new Scene(0.3, (x, y) => (inside(crop, x, y) ? CROP : 0));
  s.layer(() => s.prism(crop, 0, CROP, '#c49a2c', { top: '#f0cd55', edge: 'rgba(0,0,0,.2)' }));
  const thin = 'rgba(0,0,0,.12)';
  s.mark(strip(0.3, 0.44), 0.004, '#c9a86a', thin);
  s.mark(strip(0.44, 1), 0.003, '#e6c34f', thin);
  s.mark(disc(...MILL, 0.26, 14), CROP + 0.003, '#c9a86a', thin);
  // The threshing floor, trodden flat for the number token.
  s.mark(disc(0, 0, 0.34, 22), CROP + 0.003, '#c9a86a', thin);
  s.mark(disc(0, 0, 0.3, 22), CROP + 0.005, '#d8bb7c', thin);
  ears(s, crop, 0.062, (x, y) => Math.hypot(x - MILL[0], (y - MILL[1]) / 0.9) < 0.28 || Math.hypot(x, y / 0.9) < 0.38);
  barn(s, 0.22, 0.66);
  silo(s, 0.52, 0.54);
  haystack(s, -0.25, 0.6, 0.6);
  for (const [x, y] of [[-0.5, 0.56], [-0.38, 0.66], [-0.62, 0.5]] as const) bale(s, x, y, 0.15);
  for (let i = 0; i < 4; i++) fence(s, -0.48 + i * 0.32, 0.47, 0);
  hayWagon(s, 0.55, 0.37, 0.15);
  s.on(0.5, -0.3, () => scarecrow(s, 0.5, -0.3));
  for (const [x, y] of [[-0.1, 0.36], [0.08, 0.4]] as const) s.lump(x, y, 0.035, 0.03, '#a79c88');
  return s.finish(['#efce5b', '#efce5b'], CROP + 0.005);
}
