/**
 * The land of the illustrated look: paints the 3D tiles (tiles/) through the board's camera.
 *
 * A tile has up to a few thousand faces, so each is painted once onto a canvas of its own, and the board is
 * put together from those. While the board is zoomed or dragged they are stretched and moved along; once it
 * rests they are painted afresh, so that they are always sharp and seen from the right side.
 */
import type { Hex } from '../../../engine/src/index.ts';
import { EYE, type Camera, type Point } from './camera.ts';
import { houseDepth } from './house.ts';
import { tile } from './tiles/index.ts';
import { mill, sails } from './tiles/field.ts';
import { TILE, showing, type Face, type Vec } from './tiles/scene.ts';

/** Milliseconds without movement before tiles are painted afresh. */
const REST = 140;
/** The most pixels along a side of a tile's canvas: a tile zoomed in further is stretched. */
const LARGEST = 1400;
/** How wide the outlines of the faces are, in board units. */
const LINE = 0.0043;

interface Picture {
  canvas: HTMLCanvasElement;
  /** Where the tile's middle was on screen when it was painted, and its scale there. */
  at: Point;
  ratio: number;
  /** The picture's corner, from the tile's middle, and its size, in CSS pixels. */
  left: number;
  top: number;
  width: number;
  height: number;
}

export class Land {
  private pictures = new Map<string, Picture>();
  private timer = 0;
  private fresh = false;
  private camera: Camera;
  private z: number;
  private low: number;
  private again: () => void;

  /**
   * `z` is how far the ground of the tiles stands out in stereo, and `low` the height above which things on
   * it stand out much less. `again` asks for the board to be drawn once more.
   */
  constructor(camera: Camera, z: number, low: number, again: () => void) {
    this.camera = camera;
    this.z = z;
    this.low = low;
    this.again = again;
  }

  /** How far something at this height stands out, less what the camera itself adds for it. */
  private out(height: number) { return houseDepth(height, this.low) - height * 0.5; }

  /** Where a point of a tile appears, measured from the tile's middle. */
  private place(hex: Hex, [dx, dy, up]: Vec): Point {
    return this.camera.project(hex.x + dx, hex.y + dy, up, this.z + this.out(up));
  }

  /** What the number token of this tile lies on: its height, and what to add to the token's stereo depth. */
  rest(hex: Hex): { height: number; out: number } {
    const height = tile(hex.terrain).rest;
    return { height, out: this.out(height) };
  }

  /** Everything that stands on the tiles, the far ones first, on a board drawn in width x height CSS pixels. */
  draw(c: CanvasRenderingContext2D, hexes: Hex[], width: number, height: number) {
    const ratio = c.getTransform().a;
    let stale = false;
    const seen = new Set<string>();
    for (const hex of [...hexes].sort((a, b) => a.y - b.y)) {
      const at = this.place(hex, [0, 0, 0]);
      const box = this.box(hex, at);
      if (at.x + box.right < 0 || at.x + box.left > width || at.y + box.bottom < 0 || at.y + box.top > height) continue;
      const key = `${hex.terrain} ${hex.x} ${hex.y}`;
      seen.add(key);
      let picture = this.pictures.get(key);
      const same = picture && picture.ratio === ratio && [picture.at.x - at.x, picture.at.y - at.y, picture.at.scale - at.scale].every((d) => Math.abs(d) < 1e-6);
      if (!picture || (!same && this.fresh)) this.pictures.set(key, picture = this.picture(hex, at, box, ratio));
      else if (!same) stale = true;
      const k = at.scale / picture.at.scale;
      c.drawImage(picture.canvas, at.x + picture.left * k, at.y + picture.top * k, picture.width * k, picture.height * k);
    }
    // Tiles out of sight, or of an earlier game, are let go.
    for (const key of this.pictures.keys()) if (!seen.has(key)) this.pictures.delete(key);
    this.fresh = false;
    clearTimeout(this.timer);
    if (stale) this.timer = window.setTimeout(() => { this.fresh = true; this.again(); }, REST);
  }

  /** The windmills without their sails. Paint them after the built roads, which can run behind them. */
  mills(c: CanvasRenderingContext2D, hexes: Hex[]) {
    for (const hex of hexes) if (hex.terrain === 'field') this.faces(c, hex, mill);
  }

  /** The sails of the windmills, which turn, at this time in seconds. */
  sails(c: CanvasRenderingContext2D, hexes: Hex[], time: number) {
    const faces = sails(time);
    for (const hex of hexes) if (hex.terrain === 'field') this.faces(c, hex, faces);
  }

  /** The room a tile takes on screen, from its middle at `at`. */
  private box(hex: Hex, at: Point) {
    const { top } = tile(hex.terrain);
    const corners = [-TILE, TILE].flatMap((x) => [-TILE, TILE].flatMap((y) => [0, top].map((up) => this.place(hex, [x, y, up]))));
    const xs = corners.map((p) => p.x - at.x), ys = corners.map((p) => p.y - at.y);
    return { left: Math.min(...xs) - 2, right: Math.max(...xs) + 2, top: Math.min(...ys) - 2, bottom: Math.max(...ys) + 2 };
  }

  private picture(hex: Hex, at: Point, box: { left: number; right: number; top: number; bottom: number }, ratio: number): Picture {
    // Its pixels line up with those of the board, unless it has to be smaller than it is shown.
    const left = Math.floor((at.x + box.left) * ratio) / ratio - at.x, top = Math.floor((at.y + box.top) * ratio) / ratio - at.y;
    const fine = Math.min(ratio, LARGEST / (box.right - left), LARGEST / (box.bottom - top));
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((box.right - left) * fine);
    canvas.height = Math.ceil((box.bottom - top) * fine);
    const c = canvas.getContext('2d')!;
    c.scale(fine, fine);
    c.translate(-at.x - left, -at.y - top);
    for (const layer of tile(hex.terrain).layers) this.faces(c, hex, layer);
    return { canvas, at, ratio, left, top, width: canvas.width / fine, height: canvas.height / fine };
  }

  private faces(c: CanvasRenderingContext2D, hex: Hex, faces: Face[]) {
    c.lineJoin = 'round';
    c.lineWidth = LINE * this.place(hex, [0, 0, 0]).scale;
    for (const { points, fill, edge } of showing(faces, [EYE[0] - hex.x, EYE[1] - hex.y, EYE[2]])) {
      c.beginPath();
      points.forEach((point, i) => { const p = this.place(hex, point); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); });
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      c.strokeStyle = edge;
      c.stroke();
    }
  }
}
