import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/index.ts';
import { hexDistance } from '../src/board.ts';

test('R1: board has the right hexes, tokens and harbors on many seeds', () => {
  for (let seed = 0; seed < 200; seed++) {
    const { board, raider, deck } = createGame({ players: 4, seed });
    assert.equal(board.hexes.length, 19);
    assert.equal(board.vertices.length, 54);
    assert.equal(board.edges.length, 72);
    const count = (t: string) => board.hexes.filter((h) => h.terrain === t).length;
    assert.deepEqual(['forest', 'pasture', 'field', 'claypit', 'mountain', 'wasteland'].map(count), [4, 4, 4, 3, 3, 1]);
    assert.deepEqual(board.hexes.flatMap((h) => h.number ?? []).sort((a, b) => a - b),
      [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]);
    const hot = board.hexes.filter((h) => h.number === 6 || h.number === 8);
    for (const a of hot) for (const b of hot) assert.notEqual(hexDistance(a, b), 1, `seed ${seed}`);
    assert.equal(board.harbors.length, 9);
    const corners = board.harbors.flatMap((h) => [board.edges[h.edge]!.a, board.edges[h.edge]!.b]);
    assert.equal(new Set(corners).size, 18, 'harbors never share a corner');
    assert.ok(board.harbors.every((h) => board.edges[h.edge]!.hexes.length === 1));
    assert.equal(board.hexes[raider]!.terrain, 'wasteland');
    assert.equal(deck.length, 25);
  }
});

test('the same seed gives the same game', () => {
  assert.deepEqual(createGame({ players: 3, seed: 7 }), createGame({ players: 3, seed: 7 }));
  assert.notDeepEqual(createGame({ players: 3, seed: 7 }).board, createGame({ players: 3, seed: 8 }).board);
});

test('seats 2 to 4 players', () => {
  assert.throws(() => createGame({ players: 1, seed: 0 }));
  assert.throws(() => createGame({ players: 5, seed: 0 }));
});
