import assert from 'node:assert/strict';
import { apply, createGame, emptyResources, legalActions, type Action, type GameState, type Resources } from '../src/index.ts';

export function run(state: GameState, action: Action): GameState {
  const r = apply(state, action);
  assert.ok(r.ok, `${JSON.stringify(action)} failed: ${r.ok ? '' : r.error}`);
  return r.state;
}
export function fails(state: GameState, action: Action, error?: string) {
  const r = apply(state, action);
  assert.ok(!r.ok, `${action.type} should have been refused`);
  if (error) assert.equal(r.error, error);
}
/** A game with setup finished, at the start of the first turn. */
export function ready(players = 4, seed = 'test'): GameState {
  let s = createGame({ players, seed });
  while (s.turn.phase === 'setupSettlement' || s.turn.phase === 'setupTrail') s = run(s, legalActions(s, s.turn.player)[0]!);
  return s;
}
/** Empty board, a given player in the main phase. */
export function blank(players = 4): GameState {
  const s = createGame({ players, seed: 'blank' });
  s.turn = { player: 0, number: 5, phase: 'main', dice: [2, 2], cardPlayed: false };
  s.setupStep = players * 2;
  return s;
}
export function setHand(s: GameState, player: number, hand: Partial<Resources>) {
  const old = s.players[player]!.resources;
  const next = { ...emptyResources(), ...hand };
  for (const k of Object.keys(next) as (keyof Resources)[]) s.bank[k] += old[k] - next[k];
  s.players[player]!.resources = next;
}
/** A simple path of n edges over the board that never revisits a vertex. */
export function path(s: GameState, n: number, start = 0, avoid: number[] = []): { edges: number[]; vertices: number[] } {
  const vertices = [start];
  const edges: number[] = [];
  const seen = new Set([start, ...avoid]);
  const go = (): boolean => {
    if (edges.length === n) return true;
    const v = vertices.at(-1)!;
    for (const e of s.board.vertices[v]!.edges) {
      const { a, b } = s.board.edges[e]!;
      const next = a === v ? b : a;
      if (seen.has(next)) continue;
      seen.add(next); vertices.push(next); edges.push(e);
      if (go()) return true;
      seen.delete(next); vertices.pop(); edges.pop();
    }
    return false;
  };
  assert.ok(go(), 'no path found');
  return { edges, vertices };
}
