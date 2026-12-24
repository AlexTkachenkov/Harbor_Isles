/** Woodland: pines around a logged clearing that runs out to the tile's right edge. */
import { TERRAIN_COLORS } from '../../theme.ts';
import { stump } from './props.ts';
import { Scene, hilly, inside, mix, tone, type Flat, type Hill, type Model, type Taken, type Vec } from './scene.ts';

const HILL: Hill = { x: -0.52, y: -0.46, foot: 0.35, crown: 0.12, h: 0.07 };
const CLEARING: Flat[] = [[0.1, 0.2], [0.24, 0.06], [0.44, 0.04], [0.56, -0.08], [0.74, -0.06], [0.866, -0.14], [0.866, 0.5],
  [0.3, 0.827], [0.2, 0.68], [0.22, 0.52], [0.08, 0.4]];
const cleared = (x: number, y: number) => inside(CLEARING, x, y);

function pine(s: Scene, x: number, y: number, size: number) {
  s.post(x, y, 0.035 * size, 0, 0.1 * size, '#7a5230');
  ['#2f6a3a', '#3c7a44', '#4a8b50'].forEach((green, k) => s.cone(x, y, (0.2 - 0.035 * k) * size, (0.06 + 0.12 * k) * size, 0.22 * size, 5, green));
}

/** A bushy shrub: overlapping leafy lumps, sprigs poking out, and berries on its skin. */
function berryBush(s: Scene, x: number, y: number, size: number, k: number) {
  const greens = ['#3f8a45', '#4c9a50', '#357a3c', '#5aa85a'];
  const lumps: [x: number, y: number, r: number, z: number, h: number][] = [];
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + k; lumps.push([x + Math.cos(a) * 0.065 * size, y + Math.sin(a) * 0.055 * size, 0.075 * size, 0.01 * size * (i % 2), 0.085 * size]); }
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + k * 2; lumps.push([x + Math.cos(a) * 0.03 * size, y + Math.sin(a) * 0.025 * size, 0.07 * size, 0.05 * size, 0.09 * size]); }
  lumps.push([x, y, 0.06 * size, 0.1 * size, 0.07 * size]);
  lumps.forEach(([a, b, r, z, h], i) => s.cone(a, b, r, z, h, 5, greens[(i + k) % 4]!, i));
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + k * 3, d = 0.085 * size;
    s.cone(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9, 0.022 * size, 0.03 * size, 0.05 * size, 3, greens[(i + 1) % 4]!, a);
  }
  const berry = ['#d2284a', '#8a2a9a', '#e8543a'][k % 3]!;
  lumps.slice(0, 8).forEach(([a, b, r, z, h], i) => {
    if ((i + k) % 3 === 0) return;
    const turn = i * 2.3 + k, d = r * 0.55;
    s.post(a + Math.cos(turn) * d, b + Math.sin(turn) * d, 0.011, z + h * 0.45 - 0.004, 0.02, berry);
  });
}

/** Cut logs lying side by side along `turn`, stacked 4, 3, 2, 1. */
function logPile(s: Scene, x: number, y: number, turn: number) {
  const dx = Math.cos(turn), dy = Math.sin(turn);
  [4, 3, 2, 1].forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 0.064, z = row * 0.055, a = x - dy * o, b = y + dx * o;
      s.beam(a, b, 0.11, 0.03, turn, z, z + 0.058, (i + row) % 2 ? '#7a5230' : '#8a5e38');
      s.beam(a + dx * 0.11, b + dy * 0.11, 0.004, 0.026, turn, z + 0.004, z + 0.054, '#dcc08e');
      s.beam(a + dx * 0.112, b + dy * 0.112, 0.003, 0.011, turn, z + 0.02, z + 0.04, '#c4a36e');
    }
  });
}

/** A fallen log. */
function log(s: Scene, x: number, y: number, turn: number) {
  s.beam(x, y, 0.13, 0.035, turn, 0, 0.07, '#7a5230');
  s.beam(x, y, 0.135, 0.02, turn, 0.03, 0.075, '#8a5e38');
}

/** An axe with its blade sunk into the top of a stump of height h; the handle leans out to the left. */
function axe(s: Scene, x: number, y: number, h: number) {
  const k = 0.55, along: Flat = [-0.6, 0.8], down: Flat = [-0.8, -0.6], eye: Flat = [x + 0.09 * k, h + 0.07 * k];
  /** A shape in the upright plane, given some thickness. */
  const slab = (shape: Flat[], half: number, colour: string) => s.solid(
    [...shape.map(([u, z]): Vec => [u, y - half * k, z]), ...shape.map(([u, z]): Vec => [u, y + half * k, z])],
    [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], colour);
  const at = (a: number, b: number): Flat => [eye[0] + (along[0] * a + down[0] * b) * k, eye[1] + (along[1] * a + down[1] * b) * k];
  s.box(x, y, 0.05 * k, 0.006 * k, h + 0.007, h + 0.011, '#4a2f1a');
  slab([at(0.026, -0.028), at(-0.026, -0.028), [x + 0.036 * k, h + 0.008], [x - 0.03 * k, h + 0.008]], 0.016, '#8b93a1');
  slab([at(-0.028, -0.012), at(0.23, -0.012), at(0.23, 0.012), at(-0.028, 0.012)], 0.012, '#c08a52');
}

function mushroom(s: Scene, x: number, y: number) {
  s.post(x, y, 0.012, 0, 0.04, '#f2ecdc');
  s.cone(x, y, 0.03, 0.035, 0.035, 4, '#d2452f');
}

function grass(s: Scene, x: number, y: number, k: number) {
  const blades = ['#c4ee88', '#d2f49c', '#b8e77a', '#dff8b2'];
  for (let i = 0; i < 4; i++) {
    const a = i * 2.4 + k * 5, d = 0.025 + 0.015 * ((i + k) % 3);
    s.cone(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, 0.02, 0, 0.08 + (0.07 * ((i * 7 + k * 3) % 4)) / 3, 3, blades[(i + k) % 4]!, a);
  }
}

export function forest(): Model {
  const s = new Scene(0.3, hilly([HILL]));
  const colour = (y: number) => mix(...TERRAIN_COLORS.forest, (y + 1) / 2);
  s.layer(() => s.frustum(HILL.x, HILL.y, HILL.foot, HILL.crown, 0, HILL.h, 6, tone(colour(HILL.y), 0.9)));

  // The clearing: bare earth, stumps with an axe in one of them, and wood chips.
  const mid = CLEARING.reduce<Flat>((a, p) => [a[0] + p[0] / CLEARING.length, a[1] + p[1] / CLEARING.length], [0, 0]);
  s.mark(CLEARING, 0.002, '#b08a5c');
  s.mark(CLEARING.map(([x, y]) => [mid[0] + (x - mid[0]) * 0.68, mid[1] + (y - mid[1]) * 0.68]), 0.004, '#a37d50');
  const [cx, cy]: Flat = [0.46, 0.34];
  for (const [dx, dy, r, h] of [[-0.12, -0.1, 0.06, 0.07], [0.1, -0.14, 0.05, 0.06], [0.2, 0, 0.07, 0.09], [-0.05, 0.08, 0.045, 0.05], [0.02, 0.2, 0.06, 0.07], [0.18, 0.17, 0.04, 0.05], [-0.22, -0.02, 0.05, 0.06]] as const) {
    s.on(cx + dx, cy + dy, () => stump(s, cx + dx, cy + dy, r, h));
  }
  s.on(cx + 0.02, cy + 0.2, () => axe(s, cx + 0.02, cy + 0.2, 0.07));
  for (const [dx, dy] of [[-0.05, -0.02], [0.08, 0.06], [-0.14, 0.05], [0.12, -0.08], [0, 0.12], [-0.08, -0.16], [0.22, -0.1]] as const) {
    s.on(cx + dx, cy + dy, () => s.box(cx + dx, cy + dy, 0.012, 0.008, 0, 0.006, '#e6cfa0'));
  }
  s.on(0.12, 0.56, () => logPile(s, 0.12, 0.56, 1.25));

  // The wood itself. Where a tree would stand in the clearing there is a stump.
  const taken: Taken[] = [[cx, cy, 0.34], [0.12, 0.56, 0.2]];
  s.scatter(22, 7, 0.2, 0.1, taken, (x, y, r, k) => { taken.push([x, y, 0.08]); if (!cleared(x, y)) s.on(x, y, () => berryBush(s, x, y, 1.2 + 0.4 * r, k)); });
  s.scatter(21, 30, 0.18, 0.09, taken, (x, y, r) => { taken.push([x, y, 0.05]); s.on(x, y, () => (cleared(x, y) ? stump(s, x, y, 0.045, 0.055) : pine(s, x, y, 0.6 + 0.35 * r))); });
  s.scatter(23, 5, 0.16, 0.1, taken, (x, y, r) => { taken.push([x, y, 0.04]); s.on(x, y, () => stump(s, x, y, 0.04 + 0.025 * r, 0.05 + 0.04 * r)); });
  s.scatter(24, 1, 0.3, 0.14, taken, (x, y, r) => { taken.push([x, y, 0.13]); s.on(x, y, () => log(s, x, y, r * 3)); });
  s.scatter(25, 6, 0.12, 0.08, taken, (x, y) => { if (!cleared(x, y)) s.on(x, y, () => mushroom(s, x, y)); });
  s.scatter(26, 10, 0.12, 0.06, taken, (x, y, _, k) => { if (!cleared(x, y)) s.on(x, y, () => grass(s, x, y, k)); });
  // The drafts show the forest floor in one shade, darker than the simple look's.
  const floor = tone(colour(0.3), 0.8);
  return s.finish([floor, floor]);
}
