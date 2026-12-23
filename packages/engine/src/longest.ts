import type { GameState, PlayerId } from './types.ts';

/** Longest path through a player's trails without reusing an edge (R11.1, R11.2). */
export function longestTrail(state: GameState, player: PlayerId): number {
  const { board, trails, buildings } = state;
  const used = new Set<number>();
  const walk = (vertex: number, isStart: boolean): number => {
    const b = buildings[vertex];
    if (!isStart && b && b.player !== player) return 0;
    let best = 0;
    for (const e of board.vertices[vertex]!.edges) {
      if (trails[e] !== player || used.has(e)) continue;
      const edge = board.edges[e]!;
      used.add(e);
      best = Math.max(best, 1 + walk(edge.a === vertex ? edge.b : edge.a, false));
      used.delete(e);
    }
    return best;
  };
  let best = 0;
  for (const v of board.vertices) best = Math.max(best, walk(v.id, true));
  return best;
}
