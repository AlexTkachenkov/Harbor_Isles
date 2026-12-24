/**
 * What a 2:1 harbor's boat carries on its front deck: its resource. Picked in docs/drafts/resource-ships/.
 * Few, plain shapes: apart from the bricks, one colour a side and no lines on them.
 *
 * Sizes are in boat units (see boat.ts): u along the hull to the bow, v across it, z up from the deck. A load
 * stands between the sail's belly (u 0.25) and the rail at the bow, and low enough for the foresail.
 */
import type { Resource } from '../../../engine/src/index.ts';
import type { Shape } from './boat.ts';

type Vec = [number, number, number];
/** The boat's own tools: a place above the deck, a lit solid, and what has been painted so far. */
export interface Deck {
  at(u: number, v: number, z: number): Vec;
  solid(points: Vec[], sides: number[][], paint: string, inside?: Vec): void;
  /** How near the viewer a spot on the deck is. */
  near(u: number, v: number): number;
  shapes: Shape[];
}

const SIX = [0, 1, 2, 3, 4, 5];
const SIDES = SIX.map((i) => [i, (i + 1) % 6, ((i + 1) % 6) + 6, i + 6]);
const BOX = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]];

/** Things on the deck in the order to paint them: far to near. */
const farFirst = <T extends readonly [u: number, v: number, ...rest: unknown[]]>(deck: Deck, spots: readonly T[]) =>
  [...spots].sort((a, b) => deck.near(a[0], a[1]) - deck.near(b[0], b[1]));

/** Paint without lines: each side is edged in its own colour, which hides the seams. */
function plain(deck: Deck, points: Vec[], sides: number[][], paint: string) {
  const first = deck.shapes.length;
  deck.solid(points, sides, paint);
  for (const s of deck.shapes.slice(first)) { s.stroke = s.fill; s.width = 0.002; }
}

const corners = (deck: Deck, u0: number, u1: number, v0: number, v1: number, z0: number, z1: number) =>
  [z0, z1].flatMap((z) => [deck.at(u0, v0, z), deck.at(u1, v0, z), deck.at(u1, v1, z), deck.at(u0, v1, z)]);

/** A six-sided piece from `from` to `to`, r0 wide at the one end and r1 at the other. It stands at (u, v), or lies across the boat with its middle v high. */
function six(deck: Deck, way: 'stands' | 'lies', u: number, v: number, from: number, to: number, r0: number, r1: number, paint: string) {
  const ring = (l: number, r: number) => SIX.map((i) => {
    const a = ((i + 0.5) * Math.PI) / 3, p = u + Math.cos(a) * r, q = v + Math.sin(a) * r;
    return way === 'stands' ? deck.at(p, q, l) : deck.at(p, l, q);
  });
  plain(deck, [...ring(from, r0), ...ring(to, r1)], [...SIDES, SIX, SIX.map((i) => i + 6)], paint);
}

/** Bricks 3, 2 and 1 across, two deep in every layer, lighter towards the top. */
function clay(deck: Deck) {
  const wide = 0.162, tall = 0.12325, gap = 0.005;
  const paints = [['#a14c2d', '#b65d37'], ['#b65d37', '#cb7045'], ['#d8855a', '#cb7045']];
  paints.forEach((pair, row) => {
    const n = 3 - row;
    const bricks = [0, 1].flatMap((k) => Array.from({ length: n }, (_, i) =>
      [0.258 + (k + 0.5) * wide, (i + 0.5 - n / 2) * wide, pair[(i + k) % 2]!] as const));
    const half = wide / 2 - gap;
    for (const [u, v, paint] of farFirst(deck, bricks))
      deck.solid(corners(deck, u - half, u + half, v - half, v + half, row * tall, (row + 1) * tall), BOX, paint);
  });
}

/** Six logs lying across the boat, 3, 2 and 1: six-sided, so that they fit into each other's gaps. */
function timber(deck: Deck) {
  const r = 0.074, end = 0.235;
  const bark = ['#955a31', '#784726', '#a8652f'];
  const ring = (u: number, up: number, v: number, wide: number) => SIX.map((i) => {
    const a = ((i + 0.5) * Math.PI) / 3;
    return deck.at(u + Math.cos(a) * wide, v, up + Math.sin(a) * wide);
  });
  [3, 2, 1].forEach((n, row) => {
    const up = r + row * 1.5 * r;
    const logs = Array.from({ length: n }, (_, i) => [0.452 + (i - (n - 1) / 2) * Math.sqrt(3) * r, 0, bark[(i + 2 * row) % 3]!] as const);
    for (const [u, , paint] of farFirst(deck, logs)) {
      plain(deck, [...ring(u, up, -end, r), ...ring(u, up, end, r)], SIDES, paint);
      // The ends: pale wood in a dark rim, with one ring drawn on. Flat colours, whatever the light.
      for (const v of [-end, end]) {
        const first = deck.shapes.length;
        deck.solid(ring(u, up, v, r * 0.93), [SIX], '#f0cd92', deck.at(u, 0, up));
        deck.solid(ring(u, up, v, r * 0.45), [SIX], '#bf8443', deck.at(u, 0, up));
        const [wood, mark] = deck.shapes.slice(first);
        if (wood) Object.assign(wood, { fill: '#f0cd92', stroke: '#5f3b1f', width: 0.007 });
        if (mark) Object.assign(mark, { fill: '#bf8443', stroke: '#bf8443', width: 0.001 });
      }
    }
  });
}

/** Three bales, two below and one on top, each with two straps in the green of the sail. */
function wool(deck: Deck) {
  const strap = '#6f9f43', half = 0.017, thick = 0.004;
  const block = (...[u0, u1, v0, v1, z0, z1, paint]: [number, number, number, number, number, number, string]) =>
    plain(deck, corners(deck, u0, u1, v0, v1, z0, z1), BOX, paint);
  for (const [u0, u1, v0, v1, z0, z1] of [
    [0.262, 0.59, -0.245, -0.008, 0, 0.17], [0.262, 0.59, 0.008, 0.245, 0, 0.17], [0.282, 0.57, -0.118, 0.118, 0.172, 0.335],
  ] as const) {
    block(u0, u1, v0, v1, z0, z1, '#f4f1e6');
    for (const k of [0.27, 0.73]) {
      const v = v0 + (v1 - v0) * k;
      block(u0, u1, v - half, v + half, z1, z1 + thick, strap);
      block(u1, u1 + thick, v - half, v + half, z0, z1, strap);
    }
  }
}

/** Sheaves lying across the boat in three small piles, each two below and one on top. */
function grain(deck: Deck) {
  // `rest` is how high the middle of a lying sheaf is with its ears, the widest part, on the deck.
  const k = 0.56, r = 0.078 * k, rest = 0.1 * k;
  /** Stalks, a tie at the waist, and the ears spreading out; its middle is `up` high. */
  const sheaf = (u: number, up: number, from: number) => {
    const part = (a: number, b: number, r0: number, r1: number, paint: string) =>
      six(deck, 'lies', u, up, from + a * k, from + b * k, r0 * k, r1 * k, paint);
    part(0, 0.15, 0.07, 0.048, '#d9b04a');
    part(0.15, 0.185, 0.056, 0.056, '#8a5a2c');
    part(0.185, 0.32, 0.05, 0.1, '#f2cb4e');
    part(0.32, 0.38, 0.1, 0.05, '#f2cb4e');
  };
  for (const [u, v] of farFirst(deck, [[0.345, -0.125], [0.345, 0.125], [0.545, 0]] as const)) {
    const from = v - 0.19 * k;
    sheaf(u - r, rest, from);
    sheaf(u + r, rest, from);
    sheaf(u, rest + r * 1.6, from);
  }
}

/** One heap of rocks in three layers, with copper near the top. */
function ore(deck: Deck) {
  const light = '#8e96a8', dark = '#717a8d', copper = '#d99a4a';
  const layer = (z: number, r: number, high: number, rocks: readonly (readonly [u: number, v: number, paint: string])[]) => {
    for (const [u, v, paint] of farFirst(deck, rocks)) six(deck, 'stands', u, v, z, z + high, r, r * 0.55, paint);
  };
  layer(0, 0.092, 0.13, [[0.345, -0.15, light], [0.345, 0, dark], [0.345, 0.15, light], [0.485, -0.075, dark], [0.485, 0.075, light], [0.61, 0, dark]]);
  layer(0.13, 0.085, 0.11, [[0.39, -0.075, light], [0.39, 0.075, copper], [0.51, 0, light]]);
  layer(0.24, 0.075, 0.09, [[0.43, 0, copper]]);
}

/** Paints the load of a harbor that trades this resource 2:1. */
export const CARGO: Record<Resource, (deck: Deck) => void> = { timber, clay, wool, grain, ore };
