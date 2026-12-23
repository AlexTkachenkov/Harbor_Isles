import type { Scenario } from './data.ts';
import { shuffle, type RngState } from './rng.ts';
import type { Board, Edge, Hex, Terrain, Vertex } from './types.ts';

const SQRT3 = Math.sqrt(3);

export function hexDistance(a: Hex, b: Hex): number {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
}

/** Builds a random board for a scenario. Hex radius is 1 unit; y grows downwards. */
export function makeBoard(scenario: Scenario, rng: RngState): Board {
  const R = scenario.radius;
  const coords: [number, number][] = [];
  for (let r = -R; r <= R; r++)
    for (let q = -R; q <= R; q++) if (Math.abs(q + r) <= R) coords.push([q, r]);

  const terrain = shuffle(rng, (Object.entries(scenario.terrain) as [Terrain, number][])
    .flatMap(([t, n]) => Array<Terrain>(n).fill(t)));

  const vertices: Vertex[] = [];
  const edges: Edge[] = [];
  const vertexIds = new Map<string, number>();
  const edgeIds = new Map<string, number>();

  const hexes: Hex[] = coords.map(([q, r], id) => {
    const x = SQRT3 * (q + r / 2);
    const y = 1.5 * r;
    const hex: Hex = { id, q, r, x, y, terrain: terrain[id]!, number: null, vertices: [], edges: [] };
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 180) * (60 * i - 90);
      const vx = x + Math.cos(angle);
      const vy = y + Math.sin(angle);
      const key = `${Math.round(vx * 1000)},${Math.round(vy * 1000)}`;
      let v = vertexIds.get(key);
      if (v === undefined) {
        v = vertices.length;
        vertexIds.set(key, v);
        vertices.push({ id: v, x: vx, y: vy, hexes: [], edges: [], adjacent: [] });
      }
      vertices[v]!.hexes.push(id);
      hex.vertices.push(v);
    }
    for (let i = 0; i < 6; i++) {
      const a = hex.vertices[i]!;
      const b = hex.vertices[(i + 1) % 6]!;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      let e = edgeIds.get(key);
      if (e === undefined) {
        e = edges.length;
        edgeIds.set(key, e);
        edges.push({ id: e, a, b, hexes: [] });
        vertices[a]!.edges.push(e);
        vertices[b]!.edges.push(e);
        vertices[a]!.adjacent.push(b);
        vertices[b]!.adjacent.push(a);
      }
      edges[e]!.hexes.push(id);
      hex.edges.push(e);
    }
    return hex;
  });

  // Number tokens: reshuffle until no 6 or 8 neighbours another 6 or 8 (R1.3).
  const producing = hexes.filter((h) => h.terrain !== 'wasteland');
  const hot = (n: number | null) => n === 6 || n === 8;
  do {
    const tokens = shuffle(rng, scenario.tokens);
    producing.forEach((h, i) => (h.number = tokens[i]!));
  } while (producing.some((h) => hot(h.number) && producing.some((o) => hot(o.number) && hexDistance(h, o) === 1)));

  // Harbors: spread evenly around the coast, types shuffled.
  const angleOf = (e: Edge) =>
    Math.atan2(vertices[e.a]!.y + vertices[e.b]!.y, vertices[e.a]!.x + vertices[e.b]!.x);
  const coast = edges.filter((e) => e.hexes.length === 1).sort((a, b) => angleOf(a) - angleOf(b));
  const harbors = shuffle(rng, scenario.harbors).map((type, i) => ({
    type,
    edge: coast[Math.floor((i * coast.length) / scenario.harbors.length)]!.id,
  }));

  return { hexes, vertices, edges, harbors };
}
