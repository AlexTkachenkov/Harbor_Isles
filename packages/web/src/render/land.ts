/**
 * The land of the illustrated look: paints the 3D tiles (tiles/) through the board's camera.
 *
 * A tile has up to a few thousand faces, so the board is put together from pictures of them (pictures.ts).
 */
import type { Hex } from '../../../engine/src/index.ts';
import { EYE, type Camera, type Point } from './camera.ts';
import { houseDepth } from './house.ts';
import type { Box, Pictures } from './pictures.ts';
import { tile } from './tiles/index.ts';
import { mill, sails } from './tiles/field.ts';
import { TILE, showing, type Face, type Vec } from './tiles/scene.ts';

/** How wide the outlines of the faces are, in board units. */
const LINE = 0.0043;

export class Land {
  private camera: Camera;
  private z: number;
  private low: number;

  /**
   * `z` is how far the ground of the tiles stands out in stereo, and `low` the height above which things on
   * it stand out much less.
   */
  constructor(camera: Camera, z: number, low: number) {
    this.camera = camera;
    this.z = z;
    this.low = low;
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

  /** Everything that stands on the tiles, the far ones first. */
  draw(c: CanvasRenderingContext2D, hexes: Hex[], pictures: Pictures) {
    for (const hex of [...hexes].sort((a, b) => a.y - b.y)) {
      const { layers, top } = tile(hex.terrain);
      this.put(c, hex, `tile ${hex.terrain}`, layers, top, pictures, true);
    }
  }

  /** The windmills without their sails. Put them down after the roads, which can run behind them. */
  mills(c: CanvasRenderingContext2D, hexes: Hex[], pictures: Pictures) {
    for (const hex of hexes) if (hex.terrain === 'field') this.put(c, hex, 'mill', [mill], tile('field').top, pictures);
  }

  private put(c: CanvasRenderingContext2D, hex: Hex, name: string, layers: Face[][], top: number, pictures: Pictures, slow = false) {
    pictures.put(c, {
      key: `${name} ${hex.x} ${hex.y}`,
      at: this.place(hex, [0, 0, 0]),
      box: () => this.box(hex, top),
      paint: (on) => { for (const layer of layers) this.faces(on, hex, layer); },
      slow,
    });
  }

  /** The sails of the windmills, which turn, at this time in seconds. */
  sails(c: CanvasRenderingContext2D, hexes: Hex[], time: number) {
    const faces = sails(time);
    for (const hex of hexes) if (hex.terrain === 'field') this.faces(c, hex, faces);
  }

  /** The room on screen of what stands on a tile, up to this height. */
  private box(hex: Hex, top: number): Box {
    const corners = [-TILE, TILE].flatMap((x) => [-TILE, TILE].flatMap((y) => [0, top].map((up) => this.place(hex, [x, y, up]))));
    const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y);
    return { left: Math.min(...xs) - 2, right: Math.max(...xs) + 2, top: Math.min(...ys) - 2, bottom: Math.max(...ys) + 2 };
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
