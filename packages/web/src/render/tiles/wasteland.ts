/** Desert: plain sand with a few red mesas at the back left, cacti, low dunes and stones. */
import { TERRAIN_COLORS } from '../../theme.ts';
import { boulder } from './props.ts';
import { Scene, mix, ring, type Model, type Taken, type Vec } from './scene.ts';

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

export function wasteland(): Model {
  const s = new Scene(0.38);
  // Swept sand in the middle, where the other tiles have their number token.
  s.mark(ring(0, 0, 0.46, 24), 0.002, '#d6c392');
  mesa(s, -0.62, -0.3, 0.68, 0.3);
  mesa(s, -0.5, -0.55, 0.55, 1);
  mesa(s, -0.76, -0.04, 0.4, 0);
  dune(s, -0.4, 0.6, 0.8, 0.3);
  dune(s, 0.72, -0.28, 0.7, -0.4);
  dune(s, 0.3, 0.68, 0.75, 0);
  dune(s, 0.55, 0.1, 0.6, 0.5);
  const taken: Taken[] = [[-0.55, -0.4, 0.4], [0, 0, 0.52], [-0.4, 0.6, 0.2], [0.72, -0.28, 0.16], [0.3, 0.68, 0.18], [0.55, 0.1, 0.14]];
  s.scatter(73, 4, 0.3, 0.12, taken, (x, y, r, k) => { taken.push([x, y, 0.135]); saguaro(s, x, y, 0.55 + 0.35 * r, k * 2); });
  s.scatter(83, 7, 0.14, 0.07, taken, (x, y, r) => boulder(s, x, y, 0.3 + r * 0.25));
  const floor = mix(...TERRAIN_COLORS.wasteland, 0.65);
  return s.finish([floor, floor]);
}
