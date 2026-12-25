import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame } from '../../engine/src/index.ts';
import { RATE_TALL, RATE_WIDE, rateSpot } from '../src/render/rate.ts';

test('harbor rates lie on the water beside their boats, clear of the land, the boats and each other', () => {
  for (const seed of ['demo', 'a', 'b', 'c', 'd', 'e', 'f', 'g']) {
    const { board } = createGame({ players: 4, seed });
    const placed = board.harbors.map(({ edge }) => {
      const e = board.edges[edge]!, home = board.hexes[e.hexes[0]!]!;
      const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const boat: [number, number] = [mx + (mx - home.x) * 0.85, my + (my - home.y) * 0.85];
      return { boat, rate: rateSpot(boat, home, board.hexes) };
    });
    placed.forEach(({ boat, rate: [x, y] }, i) => {
      for (const h of board.hexes) for (const dx of [-RATE_WIDE, 0, RATE_WIDE]) for (const dy of [-RATE_TALL, RATE_TALL])
        assert.ok(Math.hypot(x + dx - h.x, y + dy - h.y) > 1.12 - 0.15, `${seed} ${i} is over land`);
      assert.ok(board.hexes.every((h) => Math.hypot(x - h.x, y - h.y) > 1.12), 'the middle is off the beach');
      assert.ok(Math.hypot(x - boat[0], y - boat[1]) <= 1.06, 'close to its boat');
      placed.forEach((other, j) => {
        if (i === j) return;
        assert.ok(Math.abs(x - other.rate[0]) > 2 * RATE_WIDE || Math.abs(y - other.rate[1]) > 2 * RATE_TALL, 'two rates overlap');
        assert.ok(Math.abs(x - other.boat[0]) > RATE_WIDE + 0.4 || Math.abs(y - other.boat[1]) > RATE_TALL + 0.3, 'over another boat');
      });
    });
  }
});
