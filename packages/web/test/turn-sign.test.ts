import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LocalSession } from '../src/session/local.ts';
import { ownTurn } from '../src/turn-sign.ts';

const start = (solo: boolean) => LocalSession.create(['A', 'B', 'C'], solo ? { hide: false, difficulty: 'easy' } : { hide: true }, () => true);
/** The game as if it were this player's turn. */
const at = (session: LocalSession, player: number, winner: number | null = null) => {
  const s = session.view();
  return { ...s, winner, turn: { ...s.turn, player } };
};

test('against bots, only your own turn counts as yours', () => {
  const session = start(true);
  assert.equal(ownTurn(session, at(session, 0)), true);
  assert.equal(ownTurn(session, at(session, 1)), false);
});

test('a finished game is nobody’s turn', () => {
  const session = start(true);
  assert.equal(ownTurn(session, at(session, 0, 1)), false);
});

test('a screen that several players share gets no sign of its own', () => {
  const session = start(false);
  assert.equal(ownTurn(session, at(session, session.seat())), false);
});
