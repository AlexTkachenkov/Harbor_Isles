/**
 * Pictures of what looks the same at every step while the board moves: the ships, piers, buildings and labels.
 * renderer.ts paints them face by face when it draws the whole board, and in between, about 30 times a second, puts
 * these pictures down instead. Each is painted the first time it is needed after a full drawing, on whole pixels of
 * the board, so that it is as sharp as what it replaces.
 */
import { hasPixels } from './canvas-size.ts';

/** A part of the board's canvas, in CSS pixels. */
export interface Box { left: number; top: number; right: number; bottom: number }
interface Stamp {
  canvas: HTMLCanvasElement;
  /** Where its corner goes, in the canvas's own pixels. */
  left: number;
  top: number;
  /** It was painted since the last full drawing. */
  fresh: boolean;
}

/** Something that moves is painted this many times, each a part of a pixel lower, unless it has many pixels itself. */
const PARTS = 4, LARGE = 250_000;

/** The whole pixels that show some of `box`, or would if it moved up or down by up to `margin`, on a canvas of this size. */
export function pixels(box: Box, ratio: number, width: number, height: number, margin = 0) {
  const left = Math.max(0, Math.floor(box.left * ratio)), top = Math.max(0 - margin, Math.floor(box.top * ratio));
  const right = Math.min(width, Math.ceil(box.right * ratio)), bottom = Math.min(height + margin, Math.ceil(box.bottom * ratio));
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Whole pixels and a part of one that together come nearest to `down` pixels. */
export function steps(down: number, parts: number): { whole: number; part: number } {
  const near = Math.round(down * parts), whole = Math.floor(near / parts);
  return { whole, part: near - whole * parts };
}

export class Stamps {
  private kept = new Map<string, Stamp>();

  /** After a full drawing everything may lie elsewhere. The canvases are used again. */
  renew() {
    for (const [key, stamp] of this.kept) {
      if (stamp.fresh) stamp.fresh = false;
      else this.kept.delete(key);
    }
  }

  /**
   * Put a picture on the board. `paint` paints it in CSS pixels, in its place on the board, and stays within `box`.
   * `down` moves it down by some CSS pixels, never more than `most`.
   */
  put(c: CanvasRenderingContext2D, key: string, box: Box, paint: (on: CanvasRenderingContext2D) => void, down = 0, most = 0) {
    const ratio = c.getTransform().a;
    const room = pixels(box, ratio, c.canvas.width, c.canvas.height, Math.ceil(most * ratio) + (most ? 1 : 0));
    if (!hasPixels(room)) return;
    const parts = most && room.width * room.height < LARGE ? PARTS : 1;
    const { whole, part } = steps(down * ratio, parts);
    const name = `${key} ${part}`;
    let stamp = this.kept.get(name);
    if (!stamp?.fresh) {
      const canvas = stamp?.canvas ?? document.createElement('canvas');
      canvas.width = room.width;
      // One more row for the part of a pixel that it is lower.
      canvas.height = room.height + 1;
      const on = canvas.getContext('2d')!;
      on.setTransform(ratio, 0, 0, ratio, -room.left, -room.top + part / parts);
      paint(on);
      this.kept.set(name, stamp = { canvas, left: room.left, top: room.top, fresh: true });
    }
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(stamp.canvas, stamp.left, stamp.top + whole);
    c.restore();
  }
}
