/**
 * Desert: the ruins of an old temple, with red mounds bunched in the back left corner, a few cacti, dunes and stones.
 * This is C of the second desert options (docs/drafts/revised-tiles/desert.html). The desert has no number token,
 * so its middle is built on too.
 */
import { TERRAIN_COLORS } from '../../theme.ts';
import { boulder } from './props.ts';
import { Scene, ring, type Model, type Taken, type Vec } from './scene.ts';

function mesa(s: Scene, x: number, y: number, size: number, turn: number) {
  for (const [r0, r1, z, h, colour] of [[0.2, 0.18, 0, 0.12, '#b9713f'], [0.175, 0.165, 0.12, 0.05, '#e0a866'], [0.16, 0.13, 0.17, 0.13, '#c47c46'], [0.14, 0.12, 0.3, 0.04, '#e8b877']] as const) {
    s.frustum(x, y, r0 * size, r1 * size, z * size, h * size, 7, colour, turn);
  }
}

/** A short crest with a long front slope and a steeper back. */
function dune(s: Scene, x: number, y: number, size: number, turn: number) {
  const c = Math.cos(turn), n = Math.sin(turn);
  const p = (u: number, v: number, z: number): Vec => [x + (u * c - v * n) * size, y + (u * n + v * c) * size, z * size];
  s.solid([p(-0.25, 0, 0), p(0, 0.15, 0), p(0.25, 0, 0), p(0, -0.1, 0), p(-0.09, -0.02, 0.12), p(0.09, -0.02, 0.12)],
    [[0, 1, 4], [1, 2, 5], [1, 5, 4], [0, 4, 3], [4, 5, 3], [5, 2, 3]], '#e6bf72', { inside: p(0, 0, 0.03), edge: 'rgba(120,80,20,.45)' });
}

/** A round cactus with two arms. */
function saguaro(s: Scene, x: number, y: number, size: number, turn: number) {
  const trunk = (a: number, b: number, r: number, z: number, h: number) => {
    s.frustum(a, b, r * size, r * 0.92 * size, z * size, h * size, 7, '#4d9a52', turn);
    s.cone(a, b, r * 0.92 * size, (z + h) * size, r * 0.9 * size, 7, '#63b060', turn);
  };
  trunk(x, y, 0.048, 0, 0.34);
  for (const [a, z, up] of [[turn * 0.3, 0.12, 0.13], [Math.PI + turn * 0.3, 0.18, 0.09]] as const) {
    const dx = Math.cos(a) * size, dy = Math.sin(a) * size;
    s.beam(x + dx * 0.068, y + dy * 0.068, 0.028 * size, 0.022 * size, a, z * size, (z + 0.045) * size, '#458c4a');
    trunk(x + dx * 0.12, y + dy * 0.12, 0.028, z, up);
  }
}

/** A column on its base; a tall one still has its capital. */
function column(s: Scene, x: number, y: number, tall: number) {
  s.box(x, y, 0.062, 0.062, 0, 0.035, '#cbbf9f');
  s.frustum(x, y, 0.045, 0.04, 0.035, tall, 8, '#e9e0c6');
  if (tall > 0.25) s.box(x, y, 0.06, 0.06, 0.035 + tall, 0.075 + tall, '#d8cdac');
}

/** The paved court, the columns round it, the lintel of the gate and the blocks that have fallen. */
function temple(s: Scene) {
  s.mark(ring(0.08, 0.24, 0.42, 8, Math.PI / 8), 0.002, '#c9b184');
  s.mark(ring(0.08, 0.24, 0.3, 8, Math.PI / 8), 0.004, '#d9c79c');
  for (const [x, y, tall] of [[-0.24, 0.05, 0.32], [0.08, 0.05, 0.32], [0.4, 0.1, 0.22], [-0.24, 0.4, 0.14], [0.44, 0.38, 0.3]] as const) column(s, x, y, tall);
  s.box(-0.08, 0.05, 0.21, 0.04, 0.395, 0.45, '#d8cdac');
  for (let i = 0; i < 3; i++) s.beam(-0.02 + i * 0.12, 0.44 + i * 0.05, 0.05, 0.042, 0.4, 0, 0.08, i % 2 ? '#d8cdac' : '#e9e0c6');
}

export function wasteland(): Model {
  const s = new Scene(0);
  temple(s);
  mesa(s, -0.6, -0.34, 0.68, 0.3);
  mesa(s, -0.39, -0.53, 0.58, 1);
  mesa(s, -0.37, -0.31, 0.42, 0);
  column(s, 0.02, -0.52, 0.18);
  column(s, 0.34, -0.4, 0.3);
  dune(s, -0.4, 0.45, 0.8, 0.3);
  dune(s, 0.6, 0.08, 0.7, -0.4);
  dune(s, 0.1, 0.72, 0.75, 0);
  const taken: Taken[] = [[-0.45, -0.4, 0.34], [0.02, -0.52, 0.12], [0.34, -0.4, 0.12], [0.08, 0.24, 0.44], [-0.4, 0.45, 0.2], [0.6, 0.08, 0.16], [0.1, 0.72, 0.18]];
  s.scatter(73, 4, 0.3, 0.12, taken, (x, y, r, k) => { taken.push([x, y, 0.135]); saguaro(s, x, y, 0.55 + 0.3 * r, k * 2); });
  s.scatter(83, 12, 0.11, 0.07, taken, (x, y, r) => { taken.push([x, y, 0.0495]); boulder(s, x, y, 0.3 + r * 0.25); });
  return s.finish([...TERRAIN_COLORS.wasteland]);
}
