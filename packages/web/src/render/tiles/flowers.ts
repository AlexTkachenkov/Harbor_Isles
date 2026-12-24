/**
 * The meadow's low-poly flowers: a petal or leaf is one flat tilted face, a stem a three-sided post, and
 * heads, cups and bells have four or five sides. `size` scales a flower and `by` lightens its colours.
 */
import { tone, vivid, type Scene, type Vec } from './scene.ts';

const EDGE = 'rgba(0,0,0,.12)';
const STEM = '#7fbf4a';
const lively = (colour: string, by: number) => vivid(tone(colour, by), 1.3);

type Flower = (s: Scene, x: number, y: number, size: number, turn: number, by: number) => void;

/** A petal pointing along `turn`, from r0 to r1 out, rising by `lift` to its tip. */
function petal(s: Scene, x: number, y: number, z: number, turn: number, r0: number, r1: number, wide: number, lift: number, colour: string) {
  const c = Math.cos(turn), n = Math.sin(turn);
  const at = (u: number, v: number, sink = 0): Vec => [x + u * c - v * n, y + u * n + v * c, z + (lift * (u - r0)) / (r1 - r0) - sink];
  s.solid([at(r0, 0), at(0.6 * r1, -wide), at(r1, 0), at(0.6 * r1, wide)], [[0, 1, 2, 3]], colour, { edge: EDGE, inside: at(0.6 * r1, 0, 0.05) });
}
const leaf = (s: Scene, x: number, y: number, z: number, turn: number, long: number, by: number) =>
  petal(s, x, y, z, turn, 0.15 * long, long, 0.3 * long, 0.25 * long, lively('#8fcf55', by));
const stem = (s: Scene, x: number, y: number, h: number, wide: number, colour: string) =>
  s.prism([[x, y - 1.5 * wide], [x + 1.3 * wide, y + 0.75 * wide], [x - 1.3 * wide, y + 0.75 * wide]], 0, h, colour, { edge: EDGE });

interface Bloom { wide?: number; lift?: number; r0?: number; disc?: number; high?: number }
/** `n` petals around a four-sided centre; the options are shares of its radius r. */
function bloom(s: Scene, x: number, y: number, z: number, r: number, n: number, turn: number, petals: string, middle: string, by: number, { wide = 0.4, lift = 0.3, r0 = 0.15, disc = 0.3, high = 0.3 }: Bloom) {
  for (let i = 0; i < n; i++) petal(s, x, y, z, turn + (i * 2 * Math.PI) / n, r0 * r, r, wide * r, lift * r, lively(petals, by));
  s.frustum(x, y, disc * r, disc * 0.8 * r, z + 0.01 * r, high * r, 4, lively(middle, by), turn + Math.PI / 4);
}

const tulip: Flower = (s, x, y, size, turn, by) => {
  const h = 0.125 * size;
  stem(s, x, y, h, 0.005 * size, lively(STEM, by));
  leaf(s, x, y, 0.05 * size, turn, 0.11 * size, by);
  leaf(s, x, y, 0.05 * size, turn + 3.14, 0.1 * size, by);
  s.frustum(x, y, 0.014 * size, 0.032 * size, h, 0.034 * size, 4, lively('#e8556a', by), turn);
  s.cone(x, y, 0.032 * size, h + 0.034 * size, 0.026 * size, 4, lively('#f2788a', by), turn);
};
const lavender: Flower = (s, x, y, size, turn, by) => {
  stem(s, x, y, 0.1 * size, 0.004 * size, lively('#7fae5a', by));
  s.frustum(x, y, 0.016 * size, 0.013 * size, 0.07 * size, 0.025 * size, 4, lively('#8f6fd6', by), turn);
  s.frustum(x, y, 0.013 * size, 0.009 * size, 0.095 * size, 0.025 * size, 4, lively('#a98be8', by), turn);
  s.cone(x, y, 0.009 * size, 0.12 * size, 0.03 * size, 4, lively('#8f6fd6', by), turn);
  leaf(s, x, y, 0.02 * size, turn, 0.07 * size, by);
  leaf(s, x, y, 0.02 * size, turn + 3.3, 0.065 * size, by);
};
const bluebell: Flower = (s, x, y, size, turn, by) => {
  stem(s, x, y, 0.13 * size, 0.004 * size, lively(STEM, by));
  leaf(s, x, y, 0.02 * size, turn, 0.08 * size, by);
  leaf(s, x, y, 0.02 * size, turn + 3.14, 0.075 * size, by);
  for (let i = 0; i < 3; i++) {
    const a = turn + i * 2.1, d = 0.014 * size;
    s.frustum(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.007 * size, 0.018 * size, (0.1 - i * 0.03) * size, 0.03 * size, 4, lively(i % 2 ? '#7a8cf0' : '#6a7be0', by), a);
  }
};
/** Three leaves around the foot. */
const rosette = (s: Scene, x: number, y: number, size: number, turn: number, by: number, longest: number) =>
  [0, 1, 2].forEach((i) => leaf(s, x, y, 0.02 * size, turn + i * 2.1, (longest - i * 0.005) * size, by));
/** A dandelion gone to seed. */
const clock: Flower = (s, x, y, size, turn, by) => {
  const h = 0.12 * size;
  stem(s, x, y, h, 0.003 * size, lively('#8fbf62', by));
  rosette(s, x, y, size, turn, by, 0.08);
  s.frustum(x, y, 0.008 * size, 0.03 * size, h, 0.02 * size, 5, lively('#e9eadf', by), turn);
  s.frustum(x, y, 0.03 * size, 0.008 * size, h + 0.02 * size, 0.02 * size, 5, lively('#f7f7ee', by), turn);
};
const dandelion: Flower = (s, x, y, size, turn, by) => {
  const h = 0.075 * size;
  stem(s, x, y, h, 0.003 * size, lively('#8fbf62', by));
  rosette(s, x, y, size, turn, by, 0.085);
  bloom(s, x, y, h, 0.042 * size, 8, turn, '#ffcf1a', '#f2a23a', by, { wide: 0.2, lift: 0.1, high: 0.2 });
};
const clover: Flower = (s, x, y, size, turn, by) => {
  const h = 0.085 * size;
  stem(s, x, y, h, 0.003 * size, lively(STEM, by));
  for (let i = 0; i < 3; i++) petal(s, x, y, 0.012 * size, turn + i * 2.1, 0.01 * size, 0.045 * size, 0.022 * size, 0.01 * size, lively('#7fc24d', by));
  s.frustum(x, y, 0.014 * size, 0.026 * size, h, 0.018 * size, 5, lively('#f58fc0', by), turn);
  s.cone(x, y, 0.026 * size, h + 0.018 * size, 0.016 * size, 5, lively('#f9b4d6', by), turn);
};
const buttercup: Flower = (s, x, y, size, turn, by) => {
  const cup: Bloom = { wide: 0.6, lift: 0.5, disc: 0.28, high: 0.35, r0: 0.1 };
  stem(s, x, y, 0.085 * size, 0.003 * size, lively(STEM, by));
  leaf(s, x, y, 0.03 * size, turn, 0.05 * size, by);
  bloom(s, x, y, 0.085 * size, 0.032 * size, 4, turn, '#ffd21f', '#f2a23a', by, cup);
  const x2 = x + 0.03 * size, y2 = y + 0.012 * size;
  stem(s, x2, y2, 0.05 * size, 0.003 * size, lively(STEM, by));
  bloom(s, x2, y2, 0.05 * size, 0.026 * size, 4, turn + 1, '#ffe14a', '#f2a23a', by, cup);
};
const forgetMeNot: Flower = (s, x, y, size, turn, by) => {
  for (let i = 0; i < 3; i++) leaf(s, x, y, 0.005 * size, turn + i * 2.1, 0.045 * size, by);
  ([[-0.02, 0.012, 0.05], [0.022, -0.004, 0.065], [0, 0.026, 0.04]] as const).forEach(([dx, dy, h], i) => {
    stem(s, x + dx * size, y + dy * size, h * size, 0.0025 * size, lively(STEM, by));
    bloom(s, x + dx * size, y + dy * size, h * size, 0.02 * size, 4, turn + i, '#8fc1ff', '#ffe066', by, { wide: 0.6 });
  });
};
/** A pink and a yellow blossom side by side. */
const blossoms: Flower = (s, x, y, size, turn, by) => {
  ([[-0.022, 0, 0.15, 0.047, '#f58fb0', '#fff3a0'], [0.026, 0.012, 0.118, 0.037, '#fff3a0', '#f2a23a']] as const).forEach(([dx, dy, h, r, petals, middle], i) => {
    stem(s, x + dx * size, y + dy * size, h * size, 0.005 * size, lively(STEM, by));
    leaf(s, x + dx * size, y + dy * size, 0.35 * h * size, turn + i * 2.2, 0.06 * size, by);
    bloom(s, x + dx * size, y + dy * size, h * size, r * size, 4, turn + i, petals, middle, by, { wide: 0.6, r0: 0.12 });
  });
};

/** How often each kind turns up: dandelions and their clocks are the common ones. The rest is dandelion too. */
const MIX: [Flower, number][] = [[dandelion, 0.23], [clock, 0.21], [tulip, 0.08], [lavender, 0.08], [bluebell, 0.08],
  [clover, 0.08], [buttercup, 0.08], [forgetMeNot, 0.08], [blossoms, 0.08]];

/** The flower that a random number from 0 to 1 picks. */
export function flower(pick: number): Flower {
  let left = pick;
  for (const [kind, share] of MIX) {
    if (left < share) return kind;
    left -= share;
  }
  return dandelion;
}
