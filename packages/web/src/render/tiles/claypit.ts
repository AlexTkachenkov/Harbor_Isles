/** Clay: a stepped quarry along the back, with a water pit and a work yard in front. */
import { TERRAIN_COLORS } from '../../theme.ts';
import { wheelbarrow } from './props.ts';
import { Scene, mix, ring, tone, type Flat, type Model } from './scene.ts';

/** Each bench of the quarry is this high. */
const STEP = 0.075;
const BENCHES: { shape: Flat[]; colour: string }[] = [
  { colour: '#a14c2d', shape: [[-0.866, -0.5], [0, -1], [0.866, -0.5], [0.866, -0.42], [0.45, -0.46], [0.05, -0.42], [-0.4, -0.47], [-0.866, -0.44]] },
  { colour: '#b65d37', shape: [[-0.75, -0.567], [0, -1], [0.75, -0.567], [0.5, -0.62], [0.2, -0.66], [-0.2, -0.62], [-0.5, -0.64]] },
  { colour: '#cb7045', shape: [[-0.55, -0.682], [0, -1], [0.55, -0.682], [0.3, -0.76], [-0.05, -0.8], [-0.3, -0.77]] },
];
const PIT: Flat = [-0.5, 0.5];

/** A stepped clay mound. */
function mound(s: Scene, x: number, y: number, size: number, turn = 0) {
  ['#9e4a2b', '#b25a35', '#c76c42'].forEach((colour, k) =>
    s.frustum(x, y, (0.15 - 0.038 * k) * size, (0.115 - 0.038 * k) * size, 0.085 * k * size, 0.085 * size, 6, colour, turn));
}

/** Cut clay blocks stacked 4, 3, 2, 1. */
function blockPile(s: Scene, x: number, y: number, size: number) {
  [4, 3, 2, 1].forEach((n, row) => {
    for (let i = 0; i < n; i++) s.box(x + (i - (n - 1) / 2) * 0.095 * size, y, 0.044 * size, 0.07 * size, row * 0.06 * size, (row + 1) * 0.06 * size, (i + row) % 2 ? '#a9472a' : '#c25a36');
  });
}

/** Three blocks just cut from the wall, on a bench at height z. */
function cutBlocks(s: Scene, x: number, y: number, z: number, k: number) {
  s.box(x - 0.05, y, 0.045, 0.04, z, z + 0.065, '#cf7448');
  s.box(x + 0.05, y + 0.01, 0.045, 0.04, z, z + 0.065, k % 2 ? '#a9472a' : '#d8855a');
  s.box(x, y, 0.045, 0.04, z + 0.065, z + 0.125, '#bd5c38');
}

function ladder(s: Scene, x: number, y: number, z: number) {
  for (const u of [-0.045, 0.045]) s.box(x + u, y, 0.01, 0.01, z, z + 0.1, '#7a5230');
  for (let k = 1; k < 5; k++) s.box(x, y, 0.045, 0.006, z + k * 0.019, z + k * 0.019 + 0.008, '#b88458');
}

function windlass(s: Scene, x: number, y: number) {
  s.post(x - 0.1, y, 0.015, 0, 0.18, '#7a5230');
  s.post(x + 0.1, y, 0.015, 0, 0.18, '#7a5230');
  s.box(x, y, 0.11, 0.012, 0.18, 0.205, '#7a5230');
  s.post(x, y, 0.012, 0.1, 0.08, '#4b4b4b');
  s.post(x, y, 0.03, 0.05, 0.05, '#8a5e38');
}

function barrel(s: Scene, x: number, y: number) {
  s.frustum(x, y, 0.06, 0.06, 0, 0.1, 6, '#8a5e38');
  s.box(x, y, 0.062, 0.062, 0.04, 0.05, '#4b4b4b');
}

export function claypit(): Model {
  const s = new Scene(0.38);
  s.mark(ring(...PIT, 0.2, 14), 0.002, '#a9603c');
  s.mark(ring(...PIT, 0.15, 12), 0.004, '#6b3a22');
  s.mark(ring(PIT[0] + 0.01, PIT[1] + 0.01, 0.09, 12), 0.006, '#4f8fa6');
  // Swept floor under the number token.
  s.mark(ring(0, 0, 0.46, 24), 0.002, '#cf8358');
  // The benches are not convex, so the point inside each has to be given for its front walls to face front.
  BENCHES.forEach(({ shape, colour }, i) => s.layer(() =>
    s.prism(shape, i * STEP, (i + 1) * STEP, colour, { inside: [0, -0.9 + 0.05 * (2 - i), (i + 0.5) * STEP] })));
  ladder(s, 0.3, -0.44, 0);
  ladder(s, -0.3, -0.64, STEP);
  mound(s, -0.62, -0.25, 0.8);
  mound(s, 0.62, -0.2, 0.8, 1);
  ([[0, -0.88, 3], [-0.5, -0.7, 2], [0.45, -0.7, 2], [0.6, -0.5, 1], [-0.62, -0.5, 1]] as const).forEach(([x, y, level], k) => cutBlocks(s, x, y, level * STEP, k));
  windlass(s, PIT[0], PIT[1] - 0.2);
  blockPile(s, 0.5, 0.45, 1.1);
  blockPile(s, -0.1, 0.74, 0.8);
  wheelbarrow(s, 0.27, 0.6);
  mound(s, 0.68, 0.2, 0.6, 2);
  mound(s, -0.66, 0.1, 0.6, 1);
  barrel(s, -0.28, 0.66);
  s.scatter(43, 16, 0.09, 0.06, [[...PIT, 0.24], [0.5, 0.45, 0.2], [-0.1, 0.74, 0.16], [0, -0.7, 0.6]],
    (x, y, r) => s.lump(x, y, 0.028 + 0.03 * r, 0.03 + 0.035 * r, r > 0.5 ? '#a85030' : '#d8865a'));
  // One shade of floor, as in the draft.
  const floor = tone(mix(...TERRAIN_COLORS.claypit, 0.65), 0.8);
  return s.finish([floor, floor]);
}
