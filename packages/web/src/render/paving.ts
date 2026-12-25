/**
 * The road of the illustrated look: a narrow old causeway along an edge, with worn stones and kerbs in the
 * player's colour, a gentle S bend and a few weeds beside it. A built road lies on the ground. While a place
 * for one is being chosen, the candidates hover over the board, with one wave running through all of them.
 * Shape and motion only, so it can be tested alone; renderer.ts draws it. Sizes are in board units, where a
 * tile's side is 1, which is also the length of an edge. Draft M2b of docs/drafts/roads/.
 */
import { underCity } from './city.ts';
import { underSettlement } from './settlement.ts';

/** The wave through the roads. Named one by one, so that settings can offer them later. */
export interface Wave {
  /** Which way it travels over the map, in radians: 0 is to the right, a quarter turn is downwards. */
  direction: number;
  /** How far a stone rises above and sinks below the middle height. */
  amplitude: number;
  /** From one crest to the next. */
  wavelength: number;
  /** How far a crest travels in a second. */
  speed: number;
}

export const WAVE: Wave = {
  direction: Math.atan(0.35),
  amplitude: 0.064,
  wavelength: (2 * Math.PI) / Math.hypot(1, 0.35),
  speed: (0.96 * Math.PI) / Math.hypot(1, 0.35),
};

/** The height a road floats at when the wave passes through its middle. */
export const FLOAT = 0.22;

/** How high the underside of the stone at this place is, `time` in milliseconds. */
export function waveHeight(x: number, y: number, time: number, wave: Wave = WAVE): number {
  const along = x * Math.cos(wave.direction) + y * Math.sin(wave.direction);
  return FLOAT + wave.amplitude * Math.sin(((2 * Math.PI) / wave.wavelength) * (wave.speed * (time / 1000) - along));
}

export type Spot = [x: number, y: number];
/** A place on the map and a height above the underside of the road. */
type Corner = [x: number, y: number, up: number];
export type End = { x: number; y: number };
/** What stands on an end of a road, if anything. */
export type Built = false | 'settlement' | 'city';

/** One solid of a road: a stone, a kerb stone, or a part of a weed or flower. */
export interface Piece {
  /** The corners of its bottom and of its top, going round. */
  low: Corner[];
  high: Corner[];
  centre: Spot;
  /** '#rrggbb', before the light falls on it. */
  colour: string;
  /** The colour of its top, where that differs. */
  top: string;
  /** The sides that face the viewer: the corner each starts at and how brightly it is lit. */
  sides: { from: number; light: number }[];
}

export const TOP_LIGHT = 0.66 + 0.48 * 0.58;

/** From kerb to kerb. */
export const WIDE = 0.14;
/** The stones' sizes come from the first, wider draft; this brings them to WIDE. */
export const K = WIDE / 0.238, G = Math.max(K, 0.55);
/** How far from a corner without a building a road stops, so that those that meet there don't overlap. junction.ts closes the gap. */
export const OPEN = (WIDE / 2) * 0.58 + 0.006;
/** The middle line of a kerb, from the middle of the road; how thick it is; and how high kerbs and stones are, give or take. */
export const KERB = { out: 0.101 * K, wide: 0.036 * K, tall: 0.051 * G };
export const STONE_TALL = 0.03 * G;
/** Half the width of a road's shadow. */
export const SHADOW = 0.072;
/** How far the road swings to each side of its edge. Short stretches swing less, so they do not kink. */
const BEND = 0.0175;
/** How much the heights of the stones differ, as a share of their middle height. */
const UNEVEN = 0.7;

const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) =>
  Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
/** The same number in [0, 1) every time it is asked for. */
export const rnd = (k: number) => { const v = Math.sin(k * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

/** The shades of a player's colour that the stones and the kerbs of a road have. */
export const tones = (colour: string) => ({
  stones: [colour, mix(colour, '#ffffff', 0.18), mix(colour, '#ffffff', 0.34), mix(colour, '#000000', 0.12)],
  kerbs: [mix(colour, '#000000', 0.24), mix(colour, '#000000', 0.38)],
});

/** How far along the edge, from corner a towards b, a building on a reaches. */
function reach(a: End, b: End, built: Built): number {
  const under = built === 'city' ? underCity : underSettlement;
  const dx = b.x - a.x, dy = b.y - a.y;
  let start = 0;
  for (let d = 0; d < 0.5; d += 0.004) {
    if ([-WIDE / 2, 0, WIDE / 2].some((o) => under(dx * d - dy * o, dy * d + dx * o))) start = d + 0.006;
  }
  return start;
}

/** Where the road runs: from `from` to `to`, as shares of the edge. `built` says what stands on each end. */
function course(a: End, b: End, built: [Built, Built]) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const from = built[0] ? reach(a, b, built[0]) : OPEN, to = 1 - (built[1] ? reach(b, a, built[1]) : OPEN), long = to - from;
  const bend = (u: number) => BEND * Math.min(1, long / 0.8) * Math.sin(((u - from) / long) * 2 * Math.PI);
  /** The place `u` of the way along the edge and `o` to the side of the road's middle line. */
  const at = (u: number, o = 0): Spot => [a.x + dx * u - dy * (o + bend(u)), a.y + dy * u + dx * (o + bend(u))];
  return { from, to, long, at };
}

/** The outline of the shadow on the ground under a road. */
export function roadShadow(a: End, b: End, built: [Built, Built] = [false, false]): Spot[] {
  const { from, long, at } = course(a, b, built);
  const side = (o: number) => Array.from({ length: 17 }, (_, i) => at(from + (long * i) / 16, o));
  return [...side(-SHADOW), ...side(SHADOW).reverse()];
}

export function solid(foot: Spot[], head: Spot[], z0: number, z1: number, colour: string, top = colour): Piece {
  const centre = [0, 1].map((k) => foot.reduce((sum, p) => sum + p[k]!, 0) / foot.length) as Spot;
  const sides = foot.flatMap((p, from) => {
    const q = foot[(from + 1) % foot.length]!;
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    let nx = (q[1] - p[1]) / length, ny = -(q[0] - p[0]) / length;
    if (nx * ((p[0] + q[0]) / 2 - centre[0]) + ny * ((p[1] + q[1]) / 2 - centre[1]) < 0) [nx, ny] = [-nx, -ny];
    // The viewer looks from the near side of the table, so only sides turned that way show.
    return ny > 0.01 ? [{ from, light: 0.66 + 0.48 * Math.max(0, -0.6 * nx + 0.55 * ny) }] : [];
  });
  return { low: foot.map(([x, y]): Corner => [x, y, z0]), high: head.map(([x, y]): Corner => [x, y, z1]), centre, colour, top, sides };
}

/** A round thing standing up, `r0` wide at its foot and `r1` at its top. */
export function drum(x: number, y: number, r0: number, r1: number, z: number, tall: number, n: number, colour: string, top = colour, turn = 0) {
  const round = (r: number) => Array.from({ length: n }, (_, i): Spot =>
    [x + r * Math.cos(turn + (i * 2 * Math.PI) / n), y + r * Math.sin(turn + (i * 2 * Math.PI) / n)]);
  return solid(round(r0), round(r1), z, z + tall, colour, top);
}

const tuft = (x: number, y: number, k: number) => [0, 1, 2, 3].map((i) =>
  drum(x + Math.cos(i * 1.6 + k) * 0.014, y + Math.sin(i * 1.6 + k) * 0.01, 0.008, 0.001, 0, 0.04 + 0.025 * rnd(k + i), 3, i % 2 ? '#5f9c3e' : '#7cb84c', undefined, i));
const bloom = (x: number, y: number, colour: string) => [
  drum(x, y, 0.004, 0.004, 0, 0.035, 3, '#4f8a35'),
  drum(x, y, 0.007, 0.018, 0.035, 0.012, 6, colour, '#ffe66b'),
];

/** The road from one corner of the map to another, in the colour of its player. */
export function causeway(a: End, b: End, colour: string, built: [Built, Built] = [false, false]): Piece[] {
  const { from, long, at } = course(a, b, built);
  const seed = Math.round((a.x + b.x) * 7 + (a.y + b.y) * 13) + 40;
  const { stones, kerbs } = tones(colour);
  const pieces: Piece[] = [];

  const rows = Math.max(3, Math.round(long / (0.095 * G))), step = long / rows;
  for (let i = 0; i < rows; i++) {
    const split = (rnd(seed + i) - 0.5) * 0.05;
    ([[-0.078, split], [split, 0.078]] as const).forEach(([lo, hi], j) => {
      const n = seed + i * 5 + j;
      const u0 = from + i * step + step * (j ? 0.18 : 0.06), u1 = u0 + step * (0.88 - 0.08 * rnd(n)), m = (u0 + u1) / 2;
      const l = lo * K, h = hi * K;
      const foot = [at(u0, l + 0.008 * K), at(m, l + 0.002 * K), at(u1, l + 0.012 * K), at(u1 - 0.008 * G, h - 0.006 * K), at(u0 + 0.01 * G, h - 0.01 * K)];
      const tall = STONE_TALL * (1 + UNEVEN * (rnd(n + 2) * 2 - 1));
      pieces.push(solid(foot, foot, 0, tall, stones[Math.floor(rnd(n + 4) * 4)]!));
    });
  }

  const count = Math.max(3, Math.round(long / (0.085 * G))), each = long / count;
  for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
    const n = seed + i + side * 20;
    const p = at(from + i * each + each * 0.08, side * KERB.out), q = at(from + i * each + each * 0.92, side * KERB.out);
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const nx = (-(q[1] - p[1]) / length) * KERB.wide / 2, ny = ((q[0] - p[0]) / length) * KERB.wide / 2;
    const foot: Spot[] = [[p[0] - nx, p[1] - ny], [q[0] - nx, q[1] - ny], [q[0] + nx, q[1] + ny], [p[0] + nx, p[1] + ny]];
    const tall = KERB.tall * (1 + UNEVEN * 0.6 * (rnd(n + 7) * 2 - 1));
    pieces.push(solid(foot, foot, 0, tall, kerbs[rnd(n + 1) > 0.5 ? 0 : 1]!));
  }

  for (const [f, side] of [[0.12, -1], [0.85, -1]] as const) pieces.push(...tuft(...at(from + long * f, side * (WIDE / 2 + 0.014)), seed + f * 9));
  const [x, y] = at(from + long * 0.3, WIDE / 2 + 0.016);
  pieces.push(...bloom(x, y, '#ffffff'), ...bloom(x + 0.025, y + 0.01, '#ff9ecb'));
  return pieces;
}
