import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, legalActions, total, RESOURCES, type Action, type GameState } from '../src/index.ts';
import { run } from './helpers.ts';

/** Random players, weighted towards building, so whole games finish. */
function move(s: GameState, rand: (n: number) => number): Action {
  if (s.turn.phase === 'discard') {
    const player = Number(Object.keys(s.discards)[0]);
    const hand = RESOURCES.flatMap((r) => Array(s.players[player]!.resources[r]).fill(r));
    const resources: Record<string, number> = {};
    for (let i = 0; i < s.discards[player]!; i++) {
      const r = hand.splice(rand(hand.length), 1)[0];
      resources[r] = (resources[r] ?? 0) + 1;
    }
    return { type: 'discard', player, resources };
  }
  const actions = legalActions(s, s.turn.player);
  const build = actions.filter((a) => ['upgradeToCity', 'placeSettlement', 'buyCard'].includes(a.type));
  if (build.length && rand(10) < 9) return build[rand(build.length)]!;
  const trails = actions.filter((a) => a.type === 'placeTrail');
  if (trails.length && rand(3) === 0) return trails[rand(trails.length)]!;
  const rest = actions.filter((a) => a.type !== 'placeTrail' && (a.type !== 'bankTrade' || rand(3) === 0));
  return (rest.length ? rest : actions)[rand((rest.length ? rest : actions).length)]!;
}

test('many random games keep the books straight and reach a winner', () => {
  let finished = 0;
  const games = 90;
  for (let g = 0; g < games; g++) {
    let x = g + 1;
    const rand = (n: number) => { x = (x * 48271) % 2147483647; return x % n; };
    let s = createGame({ players: 2 + (g % 3), seed: g });
    for (let i = 0; i < 4000 && s.winner === null; i++) {
      s = run(s, move(s, rand));
      for (const r of RESOURCES) {
        assert.equal(s.bank[r] + s.players.reduce((n, p) => n + p.resources[r], 0), 19);
        assert.ok(s.bank[r] >= 0 && s.players.every((p) => p.resources[r] >= 0));
      }
      for (const p of s.players) assert.ok(total(p.supply as never) >= 0 && p.supply.trail >= 0 && p.supply.settlement >= 0 && p.supply.city >= 0);
    }
    if (s.winner !== null) finished++;
  }
  assert.ok(finished > games * 0.9, `only ${finished} of ${games} finished`);
});
