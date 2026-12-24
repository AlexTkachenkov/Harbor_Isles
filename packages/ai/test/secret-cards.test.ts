/** R8.8: nobody else can tell that a player holds a Landmark, at any moment of a game. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, createGame, eventsFor, publicPoints, totalPoints, viewFor, type GameState } from '../../engine/src/index.ts';
import { simpleBot } from '../src/index.ts';

/** The same game, except that every Landmark this player holds is another card. */
function disguised(s: GameState, holder: number): GameState {
  const twin = structuredClone(s);
  twin.players[holder]!.cards = twin.players[holder]!.cards.map((c) => (c === 'landmark' ? 'corner' : c));
  return twin;
}

test('R8.8: others see the same game whether a player holds a Landmark or another card', () => {
  let held = 0;
  let bought = 0;
  for (let g = 0; g < 6; g++) {
    let x = g + 1;
    const bot = simpleBot(() => (x = (x * 48271) % 2147483647) / 2147483647);
    let s = createGame({ players: 2 + (g % 3), seed: `secret-${g}` });
    for (let steps = 0; s.winner === null && steps < 4000; steps++) {
      const seat = s.turn.phase === 'discard' ? Number(Object.keys(s.discards)[0]) : s.turn.player;
      const others = s.players.map((_, i) => i).filter((i) => i !== seat);
      const action = bot.choose(viewFor(s, seat), seat)!;
      const r = apply(s, action);
      assert.ok(r.ok);

      if (action.type === 'buyCard' && s.deck.at(-1) === 'landmark' && r.state.winner === null) {
        // Buying it looks exactly like buying a Guard, in the view and in what is reported.
        const twin = apply({ ...s, deck: [...s.deck.slice(0, -1), 'guard'] }, action);
        assert.ok(twin.ok);
        for (const other of [...others, null]) assert.deepEqual(eventsFor(r.events, other), eventsFor(twin.events, other));
        for (const other of others) assert.deepEqual(viewFor(r.state, other), viewFor(twin.state, other));
        bought++;
      }
      s = r.state;
      if (s.winner !== null) break;
      s.players.forEach((p, holder) => {
        if (!p.cards.includes('landmark')) return;
        held++;
        const twin = disguised(s, holder);
        s.players.forEach((_, viewer) => {
          if (viewer === holder) return;
          const view = viewFor(s, viewer);
          assert.deepEqual(view, viewFor(twin, viewer));
          assert.equal(totalPoints(view, holder), publicPoints(s, holder));
        });
      });
    }
    assert.ok(s.winner !== null, `game ${g} did not finish`);
  }
  assert.ok(bought > 5 && held > 100, `too few Landmarks to tell: ${bought} bought`);
});
