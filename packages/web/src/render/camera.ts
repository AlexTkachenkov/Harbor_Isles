/** A camera tilted a little from straight above. World: board units on the ground, h = height. */
/** How far the camera is tilted from straight above, in radians. */
export const TILT = (34 * Math.PI) / 180;
const DISTANCE = 17;
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);
/** Where the eye is, as [x, y, height] in board units: the point whose depth in raw() is 0 and that sits in the middle of the picture. */
export const EYE: [x: number, y: number, h: number] = [0, DISTANCE * SIN, DISTANCE * COS];

export interface Point { x: number; y: number; scale: number }

/** For stereo: how much nearer each unit of ground towards the viewer counts, on top of z. */
const SLOPE = 0.025;

export class Camera {
  private f = 1;
  private cx = 0;
  private cy = 0;
  // The window the board is seen through, and the size the whole board takes in it.
  private width = 0;
  private height = 0;
  private boardWidth = 0;
  private boardHeight = 0;
  /** The size of the board when the drag below was asked for. 0 before it had one. */
  private dragged = 0;
  /** What was asked for by look(), and the drag that is possible of it. */
  private zoom = 1;
  private wantX = 0;
  private wantY = 0;
  private panX = 0;
  private panY = 0;
  /** Stereo depth is counted from the ground in the middle of the window. */
  private middle = 0;

  /**
   * Pixels of the canvas in a CSS pixel. The board is only dragged by whole ones, so that a picture of
   * a part of it fits wherever it is dragged. 0 leaves the drag as it is asked for.
   */
  grid = 0;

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

  /** The direction, of length 1, from a place on the ground to the camera. */
  towards(x: number, y: number): [x: number, y: number, h: number] {
    const [dx, dy, h] = [EYE[0] - x, EYE[1] - y, EYE[2]];
    const long = Math.hypot(dx, dy, h);
    return [dx / long, dy / long, h / long];
  }

  /** Scale and centre so the given points (x, y and optional height) all fit in the canvas. */
  fit(width: number, height: number, points: [number, number, number?][], padding = 6) {
    const p = points.map(([x, y, h]) => this.raw(x, y, h));
    const xs = p.map((q) => q.x);
    const ys = p.map((q) => q.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    this.f = Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / (maxY - minY));
    // In a window of another size, what was in the middle stays there.
    if (width > 0 && height > 0) {
      if (this.dragged) {
        this.wantX *= this.f / this.dragged;
        this.wantY *= this.f / this.dragged;
      }
      this.dragged = this.f;
    }
    this.cx = width / 2 - (this.f * (minX + maxX)) / 2;
    this.cy = height / 2 - (this.f * (minY + maxY)) / 2;
    this.width = width;
    this.height = height;
    this.boardWidth = this.f * (maxX - minX) + padding * 2;
    this.boardHeight = this.f * (maxY - minY) + padding * 2;
    this.settle();
  }

  /**
   * Zoom in, where 1 shows the whole board, and drag it by some pixels. The board can't be dragged
   * further than its edges; the drag that was possible is returned.
   */
  look(zoom: number, panX: number, panY: number): { x: number; y: number } {
    this.zoom = Math.max(1, zoom);
    this.wantX = panX;
    this.wantY = panY;
    this.settle();
    return this.drag;
  }

  get drag(): { x: number; y: number } {
    return { x: this.panX, y: this.panY };
  }

  private settle() {
    const within = (want: number, board: number, window: number) => {
      const room = Math.max(0, (board * this.zoom - window) / 2);
      const got = Math.min(room, Math.max(-room, want));
      return this.grid ? Math.trunc(got * this.grid) / this.grid : got;
    };
    this.panX = within(this.wantX, this.boardWidth, this.width);
    this.panY = within(this.wantY, this.boardHeight, this.height);
    const half = this.height / 2;
    this.middle = this.zoom === 1 ? 0 : this.ground(half - this.panY / this.zoom) - this.ground(half);
  }

  /** The distance down the board of what shows at this height, before any zoom. */
  private ground(screenY: number): number {
    const v = (screenY - this.cy) / this.f;
    return (v * DISTANCE) / (COS + v * SIN);
  }

  /**
   * Sideways move in one copy. It leaves the zoom out, so zooming enlarges the picture in both
   * copies while the distance between them, which is what the eyes read as depth, stays put.
   */
  private aside(y: number, depthScale: number, z: number): number {
    return this.eye * this.f * depthScale * (z + (y - this.middle) * SLOPE);
  }

  /**
   * scale = pixels per board unit at that depth. `z` is how far a flat thing stands out in stereo;
   * it never moves anything in the flat picture, and neither does stereo move anything up or down.
   */
  project(x: number, y: number, h = 0, z = 0): Point {
    const q = this.raw(x, y, h);
    const zoomed = (flat: number, half: number, pan: number) => half + this.zoom * (flat - half) + pan;
    return {
      x: zoomed(this.cx + this.f * q.x, this.width / 2, this.panX) + this.aside(y, q.scale, z + h * 0.5),
      y: zoomed(this.cy + this.f * q.y, this.height / 2, this.panY),
      scale: this.zoom * this.f * q.scale,
    };
  }

  /**
   * A point of something standing at a place on the map, `dx` and `dy` board units from it and `height`
   * above it, in parallel projection: the same shape and size wherever it stands, seen at the angle of
   * the middle of the board. `z` is how far this point stands out in stereo.
   */
  stand(x: number, y: number, z: number, [dx, dy, height]: [number, number, number]): Point {
    const at = this.project(x, y, 0, z);
    const scale = (this.zoom * this.f) / DISTANCE;
    return { x: at.x + dx * scale, y: at.y + (dy * COS - height * SIN) * scale, scale };
  }

  /**
   * For the stereo pointer: how much further right the ground at this screen height appears in the
   * other copy. `z` is how far that ground stands out.
   */
  apart(screenY: number, z = 0): number {
    const half = this.height / 2;
    const y = this.ground(half + (screenY - half - this.panY) / this.zoom);
    return -2 * this.aside(y, 1 / (DISTANCE - y * SIN), z);
  }
}
