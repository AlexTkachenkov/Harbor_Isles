/**
 * Mountain: one sculpted massif with its peaks at the back and on both sides, snow on top, and a trail to
 * an ore mine on a ledge at the front right. The middle is a flat pad for the number token.
 */
import { TERRAIN_COLORS } from '../../theme.ts';
import { wheelbarrow } from './props.ts';
import { Scene, centre, cross, inTile, outward, random, smooth, sub, unit, type Flat, type Model, type Taken, type Vec } from './scene.ts';

const PAD = 0.32;
const SNOW = 0.42;
const DOOR: Flat = [0.46, 0.4];
/** Which way the mine opens, in radians about the vertical. */
const FACING = Math.PI * 0.72;
const TRAIL: Flat[] = [[0.05, 0.9], [0.25, 0.74], [0.1, 0.62], [0.3, 0.52], [0.42, 0.44]];

/** The places its ridges run between, as [x, y]. */
const MAIN: Flat = [-0.45, -0.55], SECOND: Flat = [0.4, -0.6], SADDLE: Flat = [-0.02, -0.64];
const WEST: Flat = [-0.7, -0.12], WEST_END: Flat = [-0.66, 0.34], EAST: Flat = [0.7, -0.2], FRONT: Flat = [-0.42, 0.62];
/** From a place and its height to another, and how wide the ridge is. */
const RIDGES: [from: Flat, high: number, to: Flat, high2: number, wide: number][] = [
  [MAIN, 0.98, SADDLE, 0.6, 0.3], [SADDLE, 0.6, SECOND, 0.78, 0.28],
  [MAIN, 0.98, WEST, 0.5, 0.26], [WEST, 0.5, WEST_END, 0.18, 0.2],
  [SECOND, 0.78, EAST, 0.44, 0.24], [EAST, 0.44, DOOR, 0.2, 0.17],
  [MAIN, 0.98, [-0.2, -0.88], 0.4, 0.22], [SECOND, 0.78, [0.2, -0.9], 0.36, 0.22],
  [WEST_END, 0.18, FRONT, 0.22, 0.16], [FRONT, 0.22, [-0.5, 0.78], 0.07, 0.14],
];

/** How far (x, y) is from the line between two places, and where along it the nearest point is, 0 to 1. */
function beside([ax, ay]: Flat, [bx, by]: Flat, x: number, y: number): [far: number, along: number] {
  const dx = bx - ax, dy = by - ay;
  const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return [Math.hypot(x - ax - dx * k, y - ay - dy * k), k];
}
/** The land levelled to height h within r of a place, with a ramp around it. */
function shelf(top: number, x: number, y: number, [px, py]: Flat, r: number, h: number, ramp: number, squash = 1): number {
  const d = Math.hypot(x - px, (y - py) * squash);
  return d < r + ramp ? top + (h - top) * smooth((r + ramp - d) / ramp) : top;
}
function height(x: number, y: number): number {
  let top = 0;
  for (const [from, high, to, high2, wide] of RIDGES) {
    const [far, k] = beside(from, to, x, y);
    const crest = high + (high2 - high) * k, reach = wide * (0.55 + 0.7 * crest);
    if (far < reach) top = Math.max(top, crest * (1 - far / reach) ** 1.25);
  }
  top = shelf(top, x, y, DOOR, 0.14, 0.1, 0.12, 0.9);
  top = shelf(top, x, y, [0, 0], PAD, 0, 0.16);
  return top * smooth((1 - outward(x, y)) / 0.2);
}
/** Is this place hidden behind higher ground, seen from the front? */
function hidden(x: number, y: number): boolean {
  const here = height(x, y);
  for (let d = 0.05; d < 1; d += 0.05) if (height(x, y + d) > here + d * 1.15 + 0.01) return true;
  return false;
}

/** The rock is lighter or darker in bands. */
const BANDS = ['#a9afbb', '#98a0b0', '#b3b8c4', '#9ea5b5', '#bac0cb'];
function rock(up: number, steep: number, k: number): string {
  const line = SNOW + 0.06 * k;
  if (up > line && steep > 0.42) return '#fbfcfd';
  if (up > line - 0.08) return '#cfd5df';
  if (steep < 0.45) return '#7d8596';
  if (up < 0.05) return '#aeb4bf';
  return BANDS[Math.min(BANDS.length - 1, Math.floor(up / 0.11))]!;
}

/** The massif as triangles, N to a side of the tile. Flat ground is left to the tile's own floor. */
function massif(s: Scene) {
  const N = 8;
  const at = (a: number, b: number): Vec | null => {
    const x = (a * 0.866) / N, y = (a * 0.5 + b) / N;
    return outward(x, y) <= 1.0001 ? [x, y, height(x, y)] : null;
  };
  const triangle = (p: Vec | null, q: Vec | null, r: Vec | null) => {
    if (!p || !q || !r) return;
    const mid = centre([p, q, r]), heights = [p[2], q[2], r[2]];
    const flat = Math.max(...heights) - Math.min(...heights) < 0.004;
    if (flat && mid[2] < 0.004) return;
    const steep = Math.abs(unit(cross(sub(q, p), sub(r, p)))[2]);
    const wave = Math.sin(Math.round(mid[0] * 400) * 127.1 + Math.round(mid[1] * 400) * 311.7) * 43758.5453;
    const trail = mid[2] < 0.5 && steep > 0.5 && TRAIL.slice(1).some((to, i) => beside(TRAIL[i]!, to, mid[0], mid[1])[0] < 0.055);
    const colour = trail ? '#d1bd96' : rock(mid[2], steep, wave - Math.floor(wave));
    s.solid([p, q, r], [[0, 1, 2]], colour, { edge: flat ? colour : 'rgba(0,0,0,.2)', inside: [mid[0], mid[1], mid[2] - 1] });
  };
  for (let a = -N; a < N; a++) for (let b = -N; b < N; b++) {
    triangle(at(a, b), at(a + 1, b), at(a, b + 1));
    triangle(at(a + 1, b), at(a + 1, b + 1), at(a, b + 1));
  }
}

/** Stones: a few big ones, scree where the land starts to rise, small ones on the flat; none behind a ridge. */
function stones(s: Scene) {
  const next = random(52);
  const used: Taken[] = [[...DOOR, 0.17], [0, 0, PAD]];
  const put = (x: number, y: number, size: number, shade: number) => {
    if (!inTile(x, y, 0.05) || height(x, y) > 0.6 || hidden(x, y)) return;
    if (used.some(([a, b, r]) => Math.hypot(a - x, b - y) < r + 0.038 * size)) return;
    used.push([x, y, 0.04 * size]);
    const r = 0.065 * size, h = 0.055 * size, up = height(x, y);
    const base = Array.from({ length: 5 }, (_, i): Vec => [x + r * Math.cos((i * 2 * Math.PI) / 5), y + r * Math.sin((i * 2 * Math.PI) / 5), up]);
    s.solid([...base, [x, y, up + h]], base.map((_, i) => [i, (i + 1) % 5, 5]), ['#8f95a2', '#a0a6b3', '#7f8592', '#aab0bc'][shade]!,
      { inside: [x, y, up + h * 0.3], bias: 0.12 });
  };
  const shade = () => Math.floor(next() * 4);
  for (const [x, y, size] of [[-0.8, 0.3, 1.6], [-0.2, 0.7, 1.4], [0.78, 0.1, 1.6], [0.15, -0.5, 1.2]] as const) put(x, y, size, shade());
  for (let n = 0; n < 380; n++) {
    const x = (next() * 2 - 1) * 0.85, y = (next() * 2 - 1) * 0.92, up = height(x, y), size = 0.4 + 0.9 * next() * next();
    if (up > 0.02 && up < 0.26 && next() < 0.45) {
      put(x, y, size, shade());
      if (next() < 0.3) put(x + 0.05, y + 0.02, size * 0.5, shade());
    } else if (up <= 0.02 && next() < 0.2) put(x, y, size * 0.6, shade());
  }
}

const COPPER = '#d99a4a', BLUE = '#5b86d6';
function orePile(s: Scene, x: number, y: number, size: number, k: number) {
  ([[0, 0, 0.05, 0.05], [0.05, 0.03, 0.04, 0.04], [-0.04, 0.04, 0.035, 0.035], [0.01, -0.04, 0.03, 0.03], [0.03, 0, 0.028, 0.078]] as const)
    .forEach(([dx, dy, r, h], i) => s.lump(x + dx * size, y + dy * size, r * size, h * size, (k + i) % 2 ? COPPER : BLUE));
}
function oreCart(s: Scene, x: number, y: number, turn: number) {
  s.beam(x, y, 0.06, 0.045, turn, 0.04, 0.115, '#6d5138');
  s.beam(x, y, 0.064, 0.049, turn, 0.1, 0.12, '#4b4b4b');
  for (const [u, v, r, colour] of [[-0.02, 0, 0.034, BLUE], [0.025, 0.01, 0.03, COPPER], [0, -0.012, 0.038, BLUE]] as const) s.cone(x + u, y + v, r, 0.12, 0.045, 5, colour);
}
/** A timber frame round a dark opening, with rails, an ore cart and piles of ore in front. */
function mine(s: Scene) {
  const [x, y] = DOOR, side = FACING + Math.PI / 2;
  /** `u` along the rock face, `v` out of it. */
  const at = (u: number, v: number): Flat => [x + Math.cos(side) * u + Math.cos(FACING) * v, y + Math.sin(side) * u + Math.sin(FACING) * v];
  s.on(x, y, () => {
    s.beam(...at(0, -0.01), 0.08, 0.03, side, 0, 0.1, '#241610');
    for (const u of [-0.1, 0.1]) s.beam(...at(u, 0.01), 0.02, 0.02, side, 0, 0.13, '#7a5230');
    s.beam(...at(0, 0.01), 0.13, 0.02, side, 0.11, 0.145, '#7a5230');
  });
  s.on(...at(0, 0.03), () => {
    for (const u of [-0.035, 0.035]) s.beam(...at(u, 0.115), 0.085, 0.008, FACING, 0.012, 0.03, '#3d3d3d');
    for (let k = 0; k <= 5; k++) s.beam(...at(0, 0.03 + 0.034 * k), 0.01, 0.06, side, 0, 0.015, '#6b4a2e');
  });
  const cart = at(0, 0.03 + 0.17 * 0.62);
  s.on(...cart, () => oreCart(s, ...cart, FACING + Math.PI / 2));
  s.on(x - 0.2, y + 0.06, () => orePile(s, x - 0.2, y + 0.06, 1.1, 0));
  s.on(x + 0.2, y + 0.04, () => orePile(s, x + 0.2, y + 0.04, 0.8, 1));
  s.on(x - 0.09, y + 0.14, () => wheelbarrow(s, x - 0.09, y + 0.14));
}

export function mountain(): Model {
  const s = new Scene(PAD, height);
  // Land and stones in one layer, so that a ridge hides what is behind it.
  s.layer(() => { massif(s); stones(s); });
  mine(s);
  const [floor] = TERRAIN_COLORS.mountain;
  return s.finish([floor, floor]);
}
