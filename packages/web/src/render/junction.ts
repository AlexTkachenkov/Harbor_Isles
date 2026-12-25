/**
 * Where roads of the illustrated look meet at a corner without a building: the road carries on round the corner.
 * Each road stops a little short of such a corner (OPEN in paving.ts). Kerbs curve through the gap from one road
 * into the next, with a few stones between them. Shape only, so it can be tested alone; renderer.ts draws it
 * together with the roads. Draft J3 of docs/drafts/roads/.
 */
import { K, KERB, OPEN, SHADOW, STONE_TALL, drum, rnd, solid, tones, type End, type Piece, type Spot } from './paving.ts';

/** A road that ends at the corner: where its other end is, and its colour. */
export interface Arm { to: End; colour: string }
/** One stone of a junction and the road it belongs to. The stone in the middle belongs to all of them: null. */
export interface Joint { piece: Piece; arm: number | null }

/** The middle stone where the roads of different players meet. */
const NEUTRAL = '#b9b2a0';

/** The corners of the map without a building where two or three of these roads meet. */
export function meetings<Road extends { id: number }>(edges: readonly { a: number; b: number }[], roads: Road[], built: (vertex: number) => boolean) {
  const at = new Map<number, Road[]>();
  for (const road of roads) {
    const { a, b } = edges[road.id]!;
    for (const vertex of [a, b]) if (!built(vertex)) at.set(vertex, [...(at.get(vertex) ?? []), road]);
  }
  return [...at].filter(([, meeting]) => meeting.length > 1).map(([vertex, meeting]) => ({ vertex, roads: meeting }));
}

/**
 * The corner seen from its middle: the roads in the order they lie around it, and for each the curve that leads
 * `out` from its middle line round to the same place beside the next road.
 */
function around(corner: End, ends: End[], out: number) {
  const roads = ends
    .map((to, arm) => ({ arm, angle: Math.atan2(to.y - corner.y, to.x - corner.x) }))
    .sort((p, q) => p.angle - q.angle);
  const at = (angle: number, along: number, across: number): Spot =>
    [corner.x + Math.cos(angle) * along - Math.sin(angle) * across, corner.y + Math.sin(angle) * along + Math.cos(angle) * across];
  return roads.map(({ arm, angle }, i) => {
    const next = roads[(i + 1) % roads.length]!;
    const turn = (next.angle - angle + 2 * Math.PI) % (2 * Math.PI);
    // It bends towards the place where the sides of the two roads would cross.
    const p = at(angle, OPEN, out), q = at(next.angle, OPEN, -out), m = at(angle + turn / 2, out / Math.sin(turn / 2), 0);
    const curve = (t: number): Spot => [0, 1].map((k) => (1 - t) ** 2 * p[k]! + 2 * t * (1 - t) * m[k]! + t * t * q[k]!) as Spot;
    return { arm, next: next.arm, outer: turn > Math.PI, place: (along: number, across: number) => at(angle, along, across), curve };
  });
}

/** The shadow on the ground under a junction. It fits between those of its roads and goes round the same way. */
export function junctionShadow(corner: End, ends: End[]): Spot[] {
  return around(corner, ends, SHADOW).flatMap(({ place, curve }) => [place(OPEN, -SHADOW), ...[0, 0.25, 0.5, 0.75, 1].map(curve)]);
}

/** The stones that join the roads meeting at a corner of the map. */
export function junction(corner: End, arms: Arm[]): Joint[] {
  const seed = Math.round(corner.x * 7 + corner.y * 13) + 100;
  const shades = arms.map(({ colour }) => tones(colour));
  const joints: Joint[] = [];

  const sides = around(corner, arms.map(({ to }) => to), KERB.out);
  sides.forEach(({ arm, next, outer, curve }, i) => {
    // Round the inside of a bend there is only room for one short stone of each road.
    const count = outer ? 3 : 2;
    for (let k = 0; k < count; k++) {
      const n = seed + i * 5 + k, owner = k < count / 2 ? arm : next;
      const p = curve(k / count + 0.02), q = curve((k + 1) / count - 0.02);
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const nx = (-(q[1] - p[1]) / length) * KERB.wide / 2, ny = ((q[0] - p[0]) / length) * KERB.wide / 2;
      const foot: Spot[] = [[p[0] - nx, p[1] - ny], [q[0] - nx, q[1] - ny], [q[0] + nx, q[1] + ny], [p[0] + nx, p[1] + ny]];
      joints.push({ piece: solid(foot, foot, 0, KERB.tall * (0.75 + 0.5 * rnd(n)), shades[owner]!.kerbs[rnd(n) > 0.5 ? 0 : 1]!), arm: owner });
    }
  });

  const stone = ([x, y]: Spot, n: number, colour: string) =>
    drum(x, y, 0.0323 * K, 0.0323 * K, 0, STONE_TALL * (0.6 + 0.9 * rnd(n + 1)), 5, colour, undefined, rnd(n) * 6);
  const shade = (arm: number, n: number) => shades[arm]!.stones[Math.floor(rnd(n + 2) * 4)]!;
  const shared = arms.every(({ colour }) => colour === arms[0]!.colour);
  joints.push({ piece: stone([corner.x, corner.y], seed, shared ? shade(0, seed) : NEUTRAL), arm: null });
  sides.forEach(({ arm, place }, i) => {
    [-1, 1].forEach((side, j) => {
      const n = seed + 1 + i * 2 + j;
      joints.push({ piece: stone(place(0.056 * K, side * 0.0374 * K), n, shade(arm, n)), arm });
    });
  });
  return joints;
}
