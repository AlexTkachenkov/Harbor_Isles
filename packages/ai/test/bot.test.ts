import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, createGame, viewFor } from '../../engine/src/index.ts';
import { simpleBot } from '../src/index.ts';

test('bots playing from their own view make only legal moves and finish games', () => {
  const lengths: number[] = [];
  for (let g = 0; g < 30; g++) {
    let x = g + 1;
    const bot = simpleBot(() => (x = (x * 48271) % 2147483647) / 2147483647);
    let s = createGame({ players: 2 + (g % 3), seed: `bot-${g}` });
    let steps = 0;
    for (; s.winner === null && steps < 4000; steps++) {
      const seat = s.turn.phase === 'discard' ? Number(Object.keys(s.discards)[0]) : s.turn.player;
      const action = bot.choose(viewFor(s, seat), seat);
      assert.ok(action, `no move in ${s.turn.phase}`);
      const r = apply(s, action);
      assert.ok(r.ok, `${action.type}: ${r.ok ? '' : r.error}`);
      s = r.state;
    }
    assert.ok(s.winner !== null, `game ${g} did not finish`);
    lengths.push(s.turn.number);
  }
  console.log(`turns per game: ${Math.min(...lengths)} to ${Math.max(...lengths)}`);
});
