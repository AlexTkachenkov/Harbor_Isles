/** Grassland: a meadow full of blades and flowers, five sheep, two fences and a pond at the right edge. */
import { TERRAIN_COLORS } from '../../theme.ts';
import { sheepBody } from '../sheep.ts';
import { flower } from './flowers.ts';
import { boulder, fence } from './props.ts';
import { Scene, hilly, mix, ring, tone, vivid, type Flat, type Hill, type Model, type Taken, type Vec } from './scene.ts';

const HILLS: Hill[] = [
  { x: -0.5, y: -0.3, foot: 0.2, crown: 0.08, h: 0.04 },
  { x: 0.45, y: 0.4, foot: 0.26, crown: 0.1, h: 0.08 },
  { x: 0.1, y: 0.62, foot: 0.2, crown: 0.08, h: 0.06 },
];
const POND: Flat = [0.55, 0];
/** Where the sheep stand, their size and which way they face, in radians about the vertical. The last one drinks. */
const FLOCK: [x: number, y: number, size: number, turn: number][] =
  [[-0.5, -0.3, 0.32, 0.6], [0.45, 0.4, 0.34, -0.5], [-0.1, -0.52, 0.3, 2.5], [-0.3, 0.56, 0.32, 1.4], [0.56, -0.22, 0.28, 0.2]];

/** The outline of a blade that tapers and leans: its foot at x, `h` high, `lean` sideways at the tip. */
function blade(x: number, h: number, wide: number, lean: number, bend: number): Flat[] {
  const left: Flat[] = [], right: Flat[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, mid = x + lean * (bend * t * t + (1 - bend) * t), half = (wide * (1 - t)) / 2 + 0.0015;
    left.push([mid - half, h * t]);
    right.push([mid + half, h * t]);
  }
  return [...left, ...right.reverse()];
}
/** The tufts of grass: upright pictures facing the viewer, one blade a little in front of the other. */
const TUFTS: { shape: Flat[]; colour: string; front: number }[][] = [
  [
    { shape: blade(-0.02, 0.125, 0.045, -0.085, 0.8), colour: '#b8e77a', front: 0 },
    { shape: blade(-0.006, 0.15, 0.04, -0.012, 0.5), colour: '#c4ee88', front: 0.002 },
    { shape: blade(0.007, 0.135, 0.04, 0.012, 0.5), colour: '#d2f49c', front: 0.004 },
    { shape: blade(0.022, 0.11, 0.045, 0.08, 0.8), colour: '#b8e77a', front: 0.006 },
  ],
  [
    { shape: blade(-0.012, 0.165, 0.036, -0.035, 0.9), colour: '#b8e77a', front: 0 },
    { shape: blade(0.012, 0.145, 0.034, 0.03, 0.9), colour: '#c4ee88', front: 0.002 },
  ],
  ([[-0.05, 0.095, -0.03, '#b8e77a'], [-0.03, 0.14, -0.012, '#c4ee88'], [-0.01, 0.15, 0.004, '#d2f49c'], [0.012, 0.125, -0.006, '#b8e77a'], [0.032, 0.14, 0.014, '#c4ee88'], [0.052, 0.09, 0.03, '#d2f49c']] as const)
    .map(([x, h, lean, colour], i) => ({ shape: blade(x, h, 0.016, lean, 0.4), colour, front: i * 0.001 })),
];

/** A flower or a tuft of grass, decided by the spot's random number r. */
function plant(s: Scene, x: number, y: number, k: number, r: number) {
  const by = 0.96 + 0.1 * ((r * 91) % 1);
  if (r >= 0.86) {
    flower((r - 0.86) / 0.14)(s, x, y, 0.48 * (0.85 + 0.3 * ((r * 53) % 1)), k * 1.7, by);
    return;
  }
  const size = (0.82 + 0.3 * ((r * 37) % 1)) * 0.7;
  for (const { shape, colour, front } of TUFTS[r < 0.33 ? 0 : r < 0.66 ? 1 : 2]!) {
    s.solid(shape.map(([u, z]): Vec => [x + u * size, y + front, z * size]), [shape.map((_, i) => i)], vivid(tone(colour, by), 1.3),
      { edge: 'rgba(0,0,0,.12)', inside: [x, y - 0.05, 0.05] });
  }
}

function sheep(s: Scene, x: number, y: number, size: number, turn: number) {
  const nod = 0.02 + 0.03 * Math.sin(x * 4 + y * 3);
  const at = ([dx, dy, up]: Vec): Vec => [x + dx, y + dy, up];
  for (const f of sheepBody(size, turn, nod)) s.face(f.points.map(at), f.normal, at(f.middle), f.fill);
}

export function pasture(): Model {
  const s = new Scene(0.38, hilly(HILLS));
  // Short, mown grass under the number token; then the pond's muddy bank, its water and its shallows.
  s.paint(ring(0, 0, 0.46, 24), '#b6dd7b');
  s.paint(ring(...POND, 0.15, 16), '#b79b6a');
  s.paint(ring(...POND, 0.11, 16), '#4fa9d2');
  s.paint(ring(POND[0] - 0.02, POND[1] - 0.015, 0.06, 14), '#80cbe8');
  s.layer(() => {
    for (const k of HILLS) s.frustum(k.x, k.y, k.foot, k.crown, 0, k.h, 6, vivid(tone(mix(...TERRAIN_COLORS.pasture, (k.y + 1) / 2), 1.05), 1.25));
  });

  for (const [x, y, size, turn] of FLOCK) s.on(x, y, () => sheep(s, x, y, size, turn));
  s.on(0.05, -0.68, () => fence(s, 0.05, -0.68, 0, 0.7));
  s.on(0.3, -0.62, () => fence(s, 0.3, -0.62, 0.2, 0.7));
  const around = (turn: number, d: number, put: (x: number, y: number) => void) => {
    const x = POND[0] + d * Math.cos(turn), y = POND[1] + d * Math.sin(turn) * 0.85;
    s.on(x, y, () => put(x, y));
  };
  [0.6, 1.9, 3.3, 4.4, 5.5].forEach((a, i) => around(a, 0.18, (x, y) => boulder(s, x, y, 0.55 + 0.25 * (i % 3))));
  [0.1, 1.2, 2.6, 3.9, 5].forEach((a, i) => around(a, 0.14, (x, y) => plant(s, x, y, i, 0.7 + 0.02 * i)));
  around(2.2, 0.24, (x, y) => plant(s, x, y, 0, 0.91));
  around(4.9, 0.23, (x, y) => plant(s, x, y, 1, 0.97));

  const taken: Taken[] = [...FLOCK.slice(0, 4).map(([x, y, size]): Taken => [x, y, 0.2 * size]),
    [0.05, -0.68, 0.18], [0.3, -0.62, 0.18], [...POND, 0.15], [0.56, -0.22, 0.2]];
  s.scatter(5, 640, 0.043, 0.04, taken, (x, y, r, k) => s.on(x, y, () => plant(s, x, y, k, r)));
  s.scatter(9, 3, 0.2, 0.1, taken, (x, y) => s.on(x, y, () => s.lump(x, y, 0.12, 0.108, '#3f8a45')));
  return s.finish(TERRAIN_COLORS.pasture);
}
