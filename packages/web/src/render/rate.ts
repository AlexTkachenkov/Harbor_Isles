/**
 * Where a harbor's rate (2:1, 3:1) goes in the illustrated look: beside its boat, on open water, never over
 * the land. Places only, so it can be tested alone; renderer.ts draws the label.
 */
type Spot = [x: number, y: number];
interface Place { x: number; y: number }

/** Half the room a rate with its picture takes, in board units. */
export const RATE_WIDE = 0.5, RATE_TALL = 0.2;
/** How far from a tile's middle its land and beach reach, and how much further up mountains and trees seem to. */
const LAND = 1.12, RISE = 0.15;

/** From the boat, the nearest first, for a boat that lies to the right of its tile. They clear its hull and sails. */
const PLACES: Spot[] = [[0, 0.56], [0.55, 0.56], [0.95, 0.15], [0.95, -0.15], [0.95, -0.45], [0, -1]];

const clearance = (x: number, y: number, hexes: Place[]) =>
  Math.min(...[-RATE_WIDE, 0, RATE_WIDE].flatMap((dx) => [-RATE_TALL, RATE_TALL].flatMap((dy) =>
    hexes.map((h) => Math.hypot(x + dx - h.x, y + dy - h.y + RISE) - LAND))));

/** The middle of the rate of a boat at `boat`, whose harbor belongs to the tile at `home`: in front of it if that is water, else on its far side. */
export function rateSpot([x, y]: Spot, home: Place, hexes: Place[]): Spot {
  const side = x < home.x ? -1 : 1;
  // Off the back of its tile the rate goes behind the boat: beside it, it would lie under the next hovering house.
  const places: Spot[] = y < home.y - 0.5 ? [[0, -1], ...PLACES] : PLACES;
  const spots = places.map(([dx, dy]): Spot => [x + dx * side, y + dy]);
  return spots.find((spot) => clearance(...spot, hexes) > 0)
    ?? spots.reduce((a, b) => (clearance(...b, hexes) > clearance(...a, hexes) ? b : a));
}
