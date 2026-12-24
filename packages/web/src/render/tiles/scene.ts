/**
 * What the land tiles of the illustrated look are built from. A tile is modelled once, as lit faces in
 * three dimensions around the tile's middle; land.ts paints it through the board's camera, so which faces
 * show and how they overlap follow from where the tile lies.
 *
 * The models come from the drafts in `docs/drafts/number-spot/` and `docs/drafts/number-space/`. Sizes are
 * as in the drafts, where a tile's side is 1; finish() scales a model to the size a tile has on the board.
 */
export type Vec = [x: number, y: number, up: number];
export type Flat = [x: number, y: number];
/** A place to keep free: its middle and radius. */
export type Taken = [x: number, y: number, radius: number];

export interface Face {
  points: Vec[];
  fill: string;
  edge: string;
  /** Its outward direction and its middle, to tell whether and how near it is seen. */
  normal: Vec;
  middle: Vec;
  /** Counts as this much nearer to the eye when faces are put in order. */
  bias: number;
}

export interface Model {
  /** The colours of the ground, at the back and at the front of the tile. */
  floor: [back: string, front: string];
  /** Painted in this order; within a layer, far faces before near ones. */
  layers: Face[][];
  /** The height of its highest point. */
  top: number;
  /** The height of the ground that the number token lies on. */
  rest: number;
}

/** How big a tile lies on the board, where its hexagon has side 1. */
export const TILE = 0.95;
const EDGE = 'rgba(0,0,0,.4)';
const LIGHT: Vec = [-0.6, 0.55, 0.58];

export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec): Vec => { const long = Math.hypot(...a) || 1; return [a[0] / long, a[1] / long, a[2] / long]; };
export const centre = (points: Vec[]): Vec =>
  [0, 1, 2].map((i) => points.reduce((sum, p) => sum + p[i]!, 0) / points.length) as Vec;

/** The faces that are turned towards the eye, the farthest first. `eye` is counted from the tile's middle. */
export function showing(faces: Face[], eye: Vec): Face[] {
  return faces
    .filter((f) => dot(f.normal, sub(eye, f.middle)) > 0)
    .map((f) => ({ f, near: f.bias - Math.hypot(...sub(eye, f.middle)) }))
    .sort((a, b) => a.near - b.near)
    .map(({ f }) => f);
}

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Vec;
const hexed = (rgb: number[]) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
/** A '#rrggbb' colour made darker (by < 1) or lighter (by > 1). */
export const tone = (hex: string, by: number) => hexed(parts(hex).map((v) => v * by));
/** From colour a to colour b. */
export const mix = (a: string, b: string, k: number) => { const to = parts(b); return hexed(parts(a).map((v, i) => v * (1 - k) + to[i]! * k)); };
/** More (k > 1) or less colourful, as bright as before. */
export function vivid(hex: string, k: number): string {
  const c = parts(hex), grey = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return hexed(c.map((v) => grey + (v - grey) * k));
}

/** The six corners of a tile. */
export const HEXAGON: Flat[] = [0, 1, 2, 3, 4, 5].map((i) => [Math.cos(Math.PI / 6 + (i * Math.PI) / 3), Math.sin(Math.PI / 6 + (i * Math.PI) / 3)]);
export const ring = (x: number, y: number, r: number, n: number, turn = 0): Flat[] =>
  Array.from({ length: n }, (_, i) => [x + r * Math.cos(turn + (i * 2 * Math.PI) / n), y + r * Math.sin(turn + (i * 2 * Math.PI) / n)]);
/** Is this spot inside the tile, at least `margin` from its edge? */
export const inTile = (x: number, y: number, margin: number) =>
  Math.abs(x) <= 0.866 - margin && Math.abs(x) * 0.5 + Math.abs(y) * 0.866 <= 0.866 - margin;
/** 0 in the middle of the tile, 1 on its edge. */
export const outward = (x: number, y: number) => Math.max(Math.abs(x) / 0.866, (Math.abs(x) * 0.5 + Math.abs(y) * 0.866) / 0.866);
export const smooth = (k: number) => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t); };
export function inside(shape: Flat[], x: number, y: number): boolean {
  return shape.reduce((within, [ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length]!;
    return (ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax) ? !within : within;
  }, false);
}

/** Random numbers that are the same every time. */
export function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Side { ids: number[]; colour: string }
interface Look { edge?: string; inside?: Vec; bias?: number }

export class Scene {
  private layers: Face[][] = [];
  private open: Face[] | null = null;
  private lift = 0;
  private clear: number;
  private ground: (x: number, y: number) => number;

  /**
   * `clear` is the radius around the middle where scatter() puts nothing, for the number token, and
   * `ground` the height of the land at a place, which on() stands things on.
   */
  constructor(clear: number, ground: (x: number, y: number) => number = () => 0) {
    this.clear = clear;
    this.ground = ground;
  }

  /** `size` is what the model is scaled by: a tile's own size, unless it is not a tile. */
  finish(floor: [string, string], rest = 0, size = TILE): Model {
    const scaled = (v: Vec): Vec => [v[0] * size, v[1] * size, v[2] * size];
    const layers = this.layers.filter((l) => l.length).map((layer) => layer.map((f) => (
      { ...f, points: f.points.map(scaled), middle: scaled(f.middle), bias: f.bias * size })));
    let top = 0;
    for (const layer of layers) for (const f of layer) for (const p of f.points) top = Math.max(top, p[2]);
    return { floor, layers, top, rest: rest * size };
  }

  /** What `draw` adds stands on the land at this place. */
  on(x: number, y: number, draw: () => void) {
    this.lift = this.ground(x, y);
    draw();
    this.lift = 0;
  }

  /** What `draw` adds is painted after everything so far, and before everything that follows. */
  layer(draw: () => void) {
    this.layers.push(this.open = []);
    draw();
    this.open = null;
  }

  /** Add a ready-made face, standing on the land. */
  face(points: Vec[], normal: Vec, middle: Vec, fill: string, edge = EDGE, bias = 0) {
    if (!this.open) this.layers.push(this.open = []);
    const up = (v: Vec): Vec => [v[0], v[1], v[2] + this.lift];
    this.open.push({ points: points.map(up), middle: up(middle), normal, fill, edge, bias });
  }

  /** A solid: its corners, and its sides as lists of corner numbers. `inside` is a point within it. */
  solid(corners: Vec[], sides: (number[] | Side)[], colour: string, { edge, inside: within = centre(corners), bias }: Look = {}) {
    for (const side of sides) {
      const [ids, paint] = Array.isArray(side) ? [side, colour] : [side.ids, side.colour];
      const points = ids.map((i) => corners[i]!);
      const middle = centre(points);
      let normal = unit(cross(sub(points[1]!, points[0]!), sub(points.at(-1)!, points[0]!)));
      if (dot(normal, sub(middle, within)) < 0) normal = [-normal[0], -normal[1], -normal[2]];
      this.face(points, normal, middle, tone(paint, 0.66 + 0.48 * Math.max(0, dot(normal, LIGHT))), edge, bias);
    }
  }

  /** An upright slab on this footprint, from height z0 to z1. `top` colours its upper side. */
  prism(foot: Flat[], z0: number, z1: number, colour: string, look: Look & { top?: string } = {}) {
    const n = foot.length;
    this.solid(
      [...foot.map(([x, y]): Vec => [x, y, z0]), ...foot.map(([x, y]): Vec => [x, y, z1])],
      [...foot.map((_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]), { ids: foot.map((_, i) => i + n), colour: look.top ?? colour }],
      colour, look,
    );
  }

  /** One flat face looking up, in a layer of its own: a mark on the ground. */
  mark(shape: Flat[], z: number, colour: string, edge = 'rgba(0,0,0,.15)') {
    const points = shape.map(([x, y]): Vec => [x, y, z]);
    const [x, y] = centre(points);
    this.layer(() => this.solid(points, [points.map((_, i) => i)], colour, { inside: [x, y, z - 1], edge }));
  }

  /** The same, in exactly this colour: not lit, and with no outline. */
  paint(shape: Flat[], colour: string) {
    const points = shape.map(([x, y]): Vec => [x, y, 0]);
    this.layer(() => this.face(points, [0, 0, 1], centre(points), colour, colour));
  }

  /** A pointed pyramid or cone with n sides. */
  cone(x: number, y: number, r: number, z0: number, h: number, n: number, colour: string, turn = 0) {
    const base = ring(x, y, r, n, turn).map(([a, b]): Vec => [a, b, z0]);
    this.solid([...base, [x, y, z0 + h]], base.map((_, i) => [i, (i + 1) % n, n]), colour, { inside: [x, y, z0 + h * 0.3] });
  }

  /** A cone cut off flat: r0 at the bottom, r1 at the top. */
  frustum(x: number, y: number, r0: number, r1: number, z0: number, h: number, n: number, colour: string, turn = 0) {
    const low = ring(x, y, r0, n, turn), high = ring(x, y, r1, n, turn);
    this.solid(
      [...low.map(([a, b]): Vec => [a, b, z0]), ...high.map(([a, b]): Vec => [a, b, z0 + h])],
      [...low.map((_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]), high.map((_, i) => i + n)],
      colour, { inside: [x, y, z0 + h / 2] },
    );
  }

  /** A box from z0 to z1; w and d are half its width and depth. */
  box(x: number, y: number, w: number, d: number, z0: number, z1: number, colour: string) {
    this.prism([[x - w, y - d], [x + w, y - d], [x + w, y + d], [x - w, y + d]], z0, z1, colour);
  }

  /** A box turned by `turn`; `long` along its direction and `wide` across are half sizes. */
  beam(x: number, y: number, long: number, wide: number, turn: number, z0: number, z1: number, colour: string) {
    const c = Math.cos(turn), s = Math.sin(turn);
    const foot: Flat[] = [[-long, -wide], [long, -wide], [long, wide], [-long, wide]];
    this.prism(foot.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]), z0, z1, colour);
  }

  /** A square post of half width r. */
  post(x: number, y: number, r: number, z0: number, h: number, colour: string) { this.box(x, y, r, r, z0, z0 + h, colour); }
  /** A rough five-sided heap. */
  lump(x: number, y: number, r: number, h: number, colour: string) { this.cone(x, y, r, 0, h, 5, colour); }

  /**
   * Call `put` for up to `count` fixed random spots: clear of the number token, `gap` from each other,
   * `margin` from the tile's edge, and off the places to `avoid`. It also gets a random number and a count.
   */
  scatter(seed: number, count: number, gap: number, margin: number, avoid: Taken[], put: (x: number, y: number, r: number, k: number) => void) {
    const next = random(seed);
    const spots: [number, number, number][] = [];
    for (let tries = 0; spots.length < count && tries < count * 60; tries++) {
      const x = (next() * 2 - 1) * 0.9, y = (next() * 2 - 1) * 0.95;
      if (!inTile(x, y, margin) || Math.hypot(x, y) < this.clear + margin + 0.05) continue;
      if (spots.some(([a, b]) => Math.hypot(a - x, b - y) < gap)) continue;
      if (avoid.some(([a, b, r]) => Math.hypot(a - x, b - y) < r + gap * 0.5)) continue;
      spots.push([x, y, next()]);
    }
    spots.forEach(([x, y, r], i) => put(x, y, r, i + 1));
  }
}

export interface Hill { x: number; y: number; foot: number; crown: number; h: number }
/** The height of the land where these flat-topped hills rise from it. */
export const hilly = (hills: Hill[]) => (x: number, y: number) => hills.reduce((top, k) => {
  const d = Math.hypot(x - k.x, y - k.y);
  return d < k.foot ? Math.max(top, k.h * Math.min(1, (k.foot - d) / (k.foot - k.crown))) : top;
}, 0);
