import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame, viewFor } from '../../engine/src/index.ts';
import { LocalSession, type Saved } from '../src/session/local.ts';
import { createSaves } from '../src/session/saves.ts';

const REGULAR = 'harbor-isles.game.v1';
const STEREO = 'harbor-isles.stereo.game.v1';

/** One browser: storage that every tab of the site shares. */
function browser(kept: Record<string, Saved> = {}, full = false) {
  const data = new Map(Object.entries(kept).map(([key, saved]) => [key, JSON.stringify(saved)]));
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { if (full) throw new Error('full'); data.set(key, value); },
    removeItem: (key: string) => void data.delete(key),
  };
  const tab = () => {
    const seen = { taken: 0, changed: 0 };
    return { seen, saves: createSaves({ taken: () => seen.taken++, changed: () => seen.changed++ }, () => storage) };
  };
  return { data, tab, stored: (key: string) => JSON.parse(data.get(key) ?? 'null') as Saved | null };
}
const game = (seed: string, turn = 0, winner: number | null = null): Saved => {
  const state = createGame({ players: 2, seed });
  return { names: [seed, 'B'], hide: false, state: { ...state, winner, turn: { ...state.turn, number: turn } } };
};
const name = (saves: { game(): Saved | null }) => saves.game()?.names[0];
const settle = (session: LocalSession) => session.send(session.legal()[0]!);

test('a game started on one page is resumed on the other, move for move', async () => {
  const { tab } = browser();
  const regular = tab(), stereo = tab();
  const first = LocalSession.create(['Ada', 'Ben'], { hide: true }, regular.saves.open());
  await settle(first);
  regular.saves.release();

  const there = new LocalSession(stereo.saves.game()!, stereo.saves.open());
  assert.deepEqual(there.view(), first.view());
  assert.deepEqual([there.names, there.hide], [['Ada', 'Ben'], true]);
  await settle(there);
  stereo.saves.release();

  const back = new LocalSession(regular.saves.game()!, regular.saves.open());
  assert.deepEqual(back.view(), there.view());
  assert.deepEqual([regular.seen.taken, stereo.seen.taken], [0, 0]);
});

test('a stereo game from before the pages shared one moves over', () => {
  const before: Record<string, Saved>[] = [{ [STEREO]: game('s') }, { [STEREO]: game('s'), [REGULAR]: game('r', 30, 1) }];
  for (const kept of before) {
    const { tab, data, stored } = browser(kept);
    assert.equal(name(tab().saves), 's');
    assert.equal(stored(REGULAR)?.names[0], 's');
    assert.equal(data.has(STEREO), false);
  }
});

test('with an old game on each page only one is kept, the shared one', () => {
  const { tab, data } = browser({ [REGULAR]: game('r', 3), [STEREO]: game('s', 9) });
  const { saves } = tab();
  assert.equal(name(saves), 'r');
  assert.equal(data.has(STEREO), false);
  assert.equal(saves.resumable(), 'Round 2');
  // When it is over there is nothing left to resume.
  saves.open()(game('r', 40, 0));
  assert.equal(name(saves), undefined);
  assert.equal(saves.resumable(), null);
});

test('a tab that resumes the game takes it from the tab that had it open', async () => {
  const { tab, stored } = browser();
  const a = tab(), b = tab();
  const old = LocalSession.create(['Ada', 'Ben'], { hide: false }, a.saves.open());
  const next = new LocalSession(b.saves.game()!, b.saves.open());
  await settle(next);

  const heard: unknown[] = [];
  old.subscribe((events) => heard.push(events));
  const before = old.view();
  assert.equal(await settle(old), null);
  assert.deepEqual(old.view(), before, 'the move did not count');
  assert.deepEqual([heard.length, a.seen.taken, b.seen.taken], [0, 1, 0]);
  assert.deepEqual(viewFor(stored(REGULAR)!.state, next.seat()), next.view(), 'and nothing was saved over the game');
  await settle(old);
  assert.equal(a.seen.taken, 1, 'said once');

  // It can be taken back.
  new LocalSession(a.saves.game()!, a.saves.open());
  b.saves.look();
  assert.equal(b.seen.taken, 1);
  a.saves.look();
  assert.deepEqual([a.seen.taken, a.seen.changed], [1, 1]);
});

test('a finished game stays on screen when another tab starts one', () => {
  const { tab } = browser();
  const a = tab(), b = tab();
  const save = a.saves.open();
  save(game('a', 40));
  save(game('a', 41, 0));
  LocalSession.create(['b', 'B'], { hide: false }, b.saves.open());
  a.saves.look();
  assert.equal(a.seen.taken, 0);
});

test('without room to save, the game still goes on and can be resumed on its page', async () => {
  const { tab } = browser({ [REGULAR]: game('old') }, true);
  const { saves, seen } = tab();
  const session = LocalSession.create(['new', 'B'], { hide: false }, saves.open());
  await settle(session);
  saves.look();
  assert.equal(seen.taken, 0);
  assert.equal(name(saves), 'new');
});
