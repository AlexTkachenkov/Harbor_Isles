/**
 * The road of the stereo pair's illustrated look: two rows of flat bricks along an edge. A built road
 * lies on the ground. While a place for one is being chosen, the candidates hover over the board,
 * with one wave running through all of them. Shape and motion only, so it can be tested alone; renderer.ts draws it. Sizes are in board units, where a tile's
 * side is 1, which is also the length of an edge.
 */

/** The wave through the roads. Named one by one, so that settings can offer them later. */
export interface Wave {
  /** Which way it travels over the map, in radians: 0 is to the right, a quarter turn is downwards. */
  direction: number;
  /** How far a brick rises above and sinks below the middle height. */
  amplitude: number;
  /** From one crest to the next. */
  wavelength: number;
  /** How far a crest travels in a second. */
  speed: number;
}

export const WAVE: Wave = {
  direction: Math.atan(0.35),
  amplitude: 0.091,
  wavelength: (2 * Math.PI) / Math.hypot(1, 0.35),
  speed: (0.96 * Math.PI) / Math.hypot(1, 0.35),
};

/** The height a road floats at when the wave passes through its middle, and a brick's thickness. */
export const FLOAT = 0.22;
export const THICK = 0.07;

/** How high the underside of the brick at this place is, `time` in milliseconds. */
export function waveHeight(x: number, y: number, time: number, wave: Wave = WAVE): number {
  const along = x * Math.cos(wave.direction) + y * Math.sin(wave.direction);
  return FLOAT + wave.amplitude * Math.sin(((2 * Math.PI) / wave.wavelength) * (wave.speed * (time / 1000) - along));
}

type Spot = [x: number, y: number];

export interface Brick {
  /** The corners of its top or bottom, going round. */
  corners: [Spot, Spot, Spot, Spot];
  centre: Spot;
  /** The sides that face the viewer: the two corners of each and how brightly it is lit. */
  sides: { from: number; to: number; light: number }[];
}

export const TOP_LIGHT = 0.66 + 0.48 * 0.58;
/** Stretches of an edge, as shares of its length: the row on one side, then the row on the other. */
const ROWS: { offset: [number, number]; bricks: [number, number][] }[] = [
  { offset: [-0.115, -0.008], bricks: [0, 1, 2, 3].map((i) => [0.13 + i * 0.185, 0.295 + i * 0.185] as [number, number]) },
  { offset: [0.008, 0.115], bricks: [[0.13, 0.205], [0.225, 0.39], [0.41, 0.575], [0.595, 0.76], [0.78, 0.855]] },
];

/** The bricks of the road from one corner of the map to another. */
export function paving(a: { x: number; y: number }, b: { x: number; y: number }): Brick[] {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  const at = (along: number, across: number): Spot => [a.x + dx * along - dy * across, a.y + dy * along + dx * across];
  return ROWS.flatMap(({ offset: [near, far], bricks }) => bricks.map(([from, to]): Brick => {
    const corners: Brick['corners'] = [at(from, near), at(to, near), at(to, far), at(from, far)];
    // Each side and the way it looks: across the road to either hand, then along it.
    const faces: [number, number, number, number][] = [
      [0, 1, dy / length, -dx / length], [2, 3, -dy / length, dx / length],
      [1, 2, dx / length, dy / length], [3, 0, -dx / length, -dy / length],
    ];
    return {
      corners,
      centre: at((from + to) / 2, (near + far) / 2),
      // The viewer looks from the near side of the table, so only sides turned that way show.
      sides: faces.filter(([, , , ny]) => ny > 0.01)
        .map(([i, j, nx, ny]) => ({ from: i, to: j, light: 0.66 + 0.48 * Math.max(0, -0.6 * nx + 0.55 * ny) })),
    };
  }));
}
