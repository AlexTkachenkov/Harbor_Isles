/** Things that stand on more than one kind of land. */
import type { Scene } from './scene.ts';

/** A cut stump with a light top; r and h are its own size. */
export function stump(s: Scene, x: number, y: number, r: number, h: number) {
  s.box(x, y, r, r, 0, h, '#7a5230');
  s.box(x, y, r * 0.84, r * 0.84, h, h + 0.007, '#dcc08e');
  s.box(x, y, r * 0.42, r * 0.42, h + 0.007, h + 0.009, '#c4a36e');
}

export function fence(s: Scene, x: number, y: number, turn: number, long = 1) {
  for (const u of [-0.16 * long, 0, 0.16 * long]) s.post(x + u * Math.cos(turn), y + u * Math.sin(turn), 0.015, 0, 0.12, '#9a6e44');
  s.beam(x, y, 0.18 * long, 0.008, turn, 0.05, 0.065, '#b88458');
  s.beam(x, y, 0.18 * long, 0.008, turn, 0.09, 0.105, '#b88458');
}

export function wheelbarrow(s: Scene, x: number, y: number) {
  s.box(x, y, 0.07, 0.045, 0.04, 0.09, '#9a6e44');
  s.box(x - 0.04, y, 0.03, 0.04, 0.09, 0.115, '#d56e46');
  s.box(x + 0.09, y, 0.012, 0.012, 0, 0.06, '#333333');
  s.beam(x - 0.1, y, 0.06, 0.008, 0.2, 0.06, 0.07, '#7a5230');
}

export const boulder = (s: Scene, x: number, y: number, size: number) => s.lump(x, y, 0.07 * size, 0.06 * size, '#7d8390');
