/** A camera tilted a little from straight above. World: board units on the ground, h = height. */
const TILT = (34 * Math.PI) / 180;
const DISTANCE = 17;
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);

export interface Point { x: number; y: number; scale: number }

/** For stereo: how much nearer each unit of ground towards the viewer counts, on top of z. */
const SLOPE = 0.025;

export class Camera {
  private f = 1;
  private cx = 0;
  private cy = 0;

  private eye: number;

  /**
   * `eye` is 0 for the ordinary flat picture. For a stereo pair it is +0.5 in one copy and -0.5 in
   * the other: nearer things then move sideways in opposite directions, and the eyes read depth.
   */
  constructor(eye = 0) {
    this.eye = eye;
  }

  private raw(x: number, y: number, h = 0) {
    const depth = DISTANCE - y * SIN - h * COS;
    return { x: x / depth, y: (y * COS - h * SIN) / depth, scale: 1 / depth };
  }

  /** Scale and centre so the given points (x, y and optional height) all fit in the canvas. */
  fit(width: number, height: number, points: [number, number, number?][], padding = 6) {
    const p = points.map(([x, y, h]) => this.raw(x, y, h));
    const xs = p.map((q) => q.x);
    const ys = p.map((q) => q.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    this.f = Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / (maxY - minY));
    this.cx = width / 2 - (this.f * (minX + maxX)) / 2;
    this.cy = height / 2 - (this.f * (minY + maxY)) / 2;
  }

  /**
   * scale = pixels per board unit at that depth. `z` is how far a flat thing stands out in stereo;
   * it never moves anything in the flat picture, and neither does stereo move anything up or down.
   */
  project(x: number, y: number, h = 0, z = 0): Point {
    const q = this.raw(x, y, h);
    const scale = this.f * q.scale;
    const aside = this.eye * scale * (z + h * 0.5 + y * SLOPE);
    return { x: this.cx + this.f * q.x + aside, y: this.cy + this.f * q.y, scale };
  }

  /**
   * For the stereo pointer: how much further right the ground at this screen height appears in the
   * other copy. `z` is how far that ground stands out.
   */
  apart(screenY: number, z = 0): number {
    const v = (screenY - this.cy) / this.f;
    const y = (v * DISTANCE) / (COS + v * SIN);
    return -2 * this.eye * (this.f / (DISTANCE - y * SIN)) * (z + y * SLOPE);
  }
}
