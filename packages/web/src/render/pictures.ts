/**
 * Pictures of the parts of the illustrated board: tiles, roads, number tokens, buildings, piers, ships and labels.
 * Each has up to a few thousand faces, so renderer.ts paints it once onto a canvas of its own and from then on puts
 * that picture down, wherever the board has been moved to.
 *
 * Moving the board changes nothing about them. While it is zoomed the pictures are stretched, and once it rests they
 * are painted afresh, a few at a time, so that they are always sharp in the end. Those just outside the window are
 * painted while nothing else happens, ready for when they are dragged into sight.
 */
import type { Point } from './camera.ts';
import { hasPixels } from './canvas-size.ts';

/** A part of the board's canvas, in CSS pixels. */
export interface Box { left: number; top: number; right: number; bottom: number }

/** Milliseconds without movement before pictures are painted afresh. */
const REST = 140;
/** Milliseconds that painting afresh may take in one drawing, and between two pictures that are not needed yet. */
const BUDGET = 8, PAUSE = 50;
/** The most pixels along a side of a picture: something zoomed in further is stretched. */
const LARGEST = 1400;
/** A picture with no more pixels than this is kept when it goes out of sight, to be stretched when it comes back. */
const SMALL = 150_000;
/** How far outside the window pictures are painted ahead, as a share of its size. */
const AHEAD = 0.6;
/** What moves up and down is painted this many times, each a part of a pixel lower, up to this many pixels in a board unit. */
const PARTS = 4, FINE = 500;

interface Picture {
  canvas: HTMLCanvasElement;
  /** Where the part's own spot was on the screen when it was painted, and the scale there. */
  at: Point;
  /** Pixels in a CSS pixel: of the board, and of this picture where that is less. */
  ratio: number;
  fine: number;
  /** The picture's corner, in its own pixels from the corner of the window. */
  left: number;
  top: number;
  /** Smaller than it could be, for a part that is far away. */
  rough: boolean;
  /** An earlier, small one for when this one is let go. */
  small: Picture | null;
}

export interface Part {
  /** Names the part and all that its look depends on. */
  key: string;
  /** Where its own spot appears now. */
  at: Point;
  /** The room it takes now. */
  box: () => Box;
  /** Paints it where it is now, in CSS pixels. */
  paint: (on: CanvasRenderingContext2D) => void;
  /** It takes long to paint, so it may come a few drawings later than the rest. A small picture of it is always kept. */
  slow?: boolean;
}

/** Whole pixels and a part of one that together come nearest to `down` pixels. */
export function steps(down: number, parts: number): { whole: number; part: number } {
  const near = Math.round(down * parts), whole = Math.floor(near / parts);
  return { whole, part: near - whole * parts };
}

/** How far a box is outside a window of this size, as a share of that size: 0 when some of it can be seen. */
export const outside = ({ left, top, right, bottom }: Box, width: number, height: number) =>
  Math.max(0, -right / width, (left - width) / width, -bottom / height, (top - height) / height);

const area = ({ canvas }: Picture) => canvas.width * canvas.height;

export class Pictures {
  private kept = new Map<string, Picture>();
  /** The parts asked for since the last full drawing began, and those of them that are near the window. */
  private asked = new Set<string>();
  private near = new Set<string>();
  /** Parts just outside the window that have no sharp picture yet, and slow ones farther away that have none at all. */
  private ahead: (() => void)[] = [];
  private later: (() => void)[] = [];
  private first = true;
  /** Where the board was in the last full drawing, and where it last rested. */
  private view = '';
  private rested = '';
  private spent = 0;
  private stale = false;
  private timer = 0;
  private drawing = false;
  private width = 0;
  private height = 0;
  private again: () => void;

  /** `again` asks for a full drawing. */
  constructor(again: () => void) {
    this.again = again;
  }

  /** A full drawing begins, in a window of this size. `view` tells apart the places and zooms of the board. */
  begin(view: string, width: number, height: number) {
    this.hold();
    this.drawing = true;
    this.view = view;
    this.width = width;
    this.height = height;
    // Nothing to stretch yet.
    this.first = !this.kept.size;
    if (this.first) this.rested = view;
    this.asked.clear();
    this.near.clear();
    this.ahead = [];
    this.later = [];
    this.spent = 0;
    this.stale = false;
  }

  /** The board is about to change: nothing may be painted ahead for how it was. */
  hold() { clearTimeout(this.timer); }

  /** What moves is about to be drawn again, over a board that stays as it is. */
  step() { this.spent = 0; }

  /** The full drawing is done. */
  end() {
    this.drawing = false;
    for (const [key, picture] of this.kept) {
      const name = key.split('/')[0]!;
      if (!this.asked.has(name)) this.kept.delete(key);
      else if (this.view === this.rested && !this.near.has(name) && area(picture) > SMALL) {
        if (picture.small) this.kept.set(key, picture.small);
        else this.kept.delete(key);
      }
    }
    if (this.view !== this.rested) {
      this.timer = window.setTimeout(() => { this.rested = this.view; this.again(); }, REST);
    } else if (this.stale) this.again();
    else this.next();
  }

  /** Paint what lies just outside the window, one after the other. */
  private next() {
    const paint = this.ahead.shift() ?? this.later.shift();
    if (paint) this.timer = window.setTimeout(() => { paint(); this.next(); }, PAUSE);
  }

  /** Put a part on the board, `down` CSS pixels lower. `moves` is for what goes up and down all the time. */
  put(c: CanvasRenderingContext2D, { key, at, box, paint, slow = false }: Part, down = 0, moves = false) {
    const ratio = c.getTransform().a;
    const parts = moves && at.scale * ratio < FINE ? PARTS : 1;
    const { whole, part } = steps(down * ratio, parts);
    const name = moves ? `${key}/${part}` : key;
    let picture = this.kept.get(name);
    const sharp = picture && !picture.rough && picture.ratio === ratio && Math.abs(picture.at.scale / at.scale - 1) < 1e-6;
    const room = picture ? this.place(picture, at) : box();
    const far = outside(room, this.width, this.height);
    if (this.drawing) {
      this.asked.add(key);
      if (far < AHEAD) this.near.add(key);
    }
    const make = (most = LARGEST) => {
      const before = this.kept.get(name);
      const made = this.picture(at, box(), paint, ratio, part / parts, most);
      if (!made) return undefined;
      if (before) made.small = area(before) <= SMALL && area(before) < area(made) ? before : before.small;
      if (made.small) made.small.small = null;
      this.kept.set(name, made);
      return made;
    };
    if (far) {
      if (this.drawing && far < AHEAD && !sharp) this.ahead.push(() => void make());
      else if (this.drawing && slow && !picture) this.later.push(() => void make(Math.sqrt(SMALL)));
      return;
    }
    if (!sharp && (!picture || this.view === this.rested)) {
      if (this.spent < BUDGET || (!picture && (this.first || !slow))) {
        const start = performance.now();
        picture = make();
        this.spent += performance.now() - start;
      } else this.stale = true;
    }
    if (!picture) return;
    const k = at.scale / picture.at.scale;
    if (picture.ratio === ratio && picture.fine === ratio && Math.abs(k - 1) < 1e-6) {
      // On whole pixels it stays as sharp as it was painted.
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(picture.canvas, picture.left + Math.round((at.x - picture.at.x) * ratio), picture.top + Math.round((at.y - picture.at.y) * ratio) + whole);
      c.restore();
    } else {
      const { left, top, right, bottom } = this.place(picture, at);
      c.drawImage(picture.canvas, left, top + (moves ? down : 0), right - left, bottom - top);
    }
  }

  /** The room that a picture takes with its spot at this place. */
  private place({ canvas, at: was, fine, left, top }: Picture, at: Point): Box {
    const k = at.scale / was.scale, x = at.x + (left / fine - was.x) * k, y = at.y + (top / fine - was.y) * k;
    return { left: x, top: y, right: x + (canvas.width / fine) * k, bottom: y + (canvas.height / fine) * k };
  }

  private picture(at: Point, box: Box, paint: Part['paint'], ratio: number, lower: number, most: number): Picture | null {
    // Its pixels line up with those of the board, unless it has to be smaller than it is shown.
    const fine = Math.min(ratio, most / (box.right - box.left), most / (box.bottom - box.top));
    const left = Math.floor(box.left * fine), top = Math.floor(box.top * fine);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(box.right * fine) - left;
    canvas.height = Math.ceil(box.bottom * fine) - top + (lower ? 1 : 0);
    if (!hasPixels(canvas)) return null;
    const on = canvas.getContext('2d')!;
    on.setTransform(fine, 0, 0, fine, -left, -top + lower);
    paint(on);
    return { canvas, at, ratio, fine, left, top, rough: most < LARGEST && fine < ratio, small: null };
  }
}
